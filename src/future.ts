import { TimeoutError } from './errors.js'
import type { Canceler, Executor, MaybePromise, PromiseWithCancel } from './types.js'

export interface FutureWithResolvers<T> {
  promise: Future<T>
  resolve: (value: MaybePromise<T>) => void
  reject: (reason?: any) => void
}

export interface FutureConstructor extends PromiseConstructor {
  new<T>(executor: (resolve: (value: MaybePromise<T>) => void, reject: (reason?: any) => void) => void): Future<T>

  resolve(): Future<void>
  resolve<T>(value: MaybePromise<T>): Future<Awaited<T>>
  reject<T = never>(reason?: any): Future<T>

  all<T extends readonly unknown[] | []>(values: T): Future<{ -readonly [P in keyof T]: Awaited<T[P]>; }>
  all<T>(values: Iterable<MaybePromise<T>>): Future<Awaited<T>[]>

  race<T extends readonly unknown[] | []>(values: T): Future<Awaited<T[number]>>
  race<T>(values: Iterable<MaybePromise<T>>): Future<Awaited<T>>

  allSettled<T extends readonly unknown[] | []>(values: T): Future<{
    -readonly [P in keyof T]: PromiseSettledResult<Awaited<T[P]>>;
  }>
  allSettled<T>(values: Iterable<MaybePromise<T>>): Future<PromiseSettledResult<Awaited<T>>[]>

  any<T extends readonly unknown[] | []>(values: T): Future<Awaited<T[number]>>
  any<T>(values: Iterable<MaybePromise<T>>): Future<Awaited<T>>

  // es2024
  withResolvers<T>(): FutureWithResolvers<T>

  // exnext
  try<T, U extends unknown[]>(callbackFn: (...args: U) => MaybePromise<T>, ...args: U): Future<Awaited<T>>

  // Future
  isCancellable<T>(value: unknown): value is PromiseWithCancel<T>
  withCancel<T>(value: PromiseLike<T>, canceler?: Canceler): Future<Awaited<T>>
}

interface Future<T> {
  finally(onfinally?: (() => void) | undefined | null): Future<T>
  catch<TResult = never>(
    onrejected?: ((reason: any) => MaybePromise<TResult>) | undefined | null
  ): Future<T | TResult>
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class Future<T> extends Promise<T> {
  readonly [Symbol.toStringTag] = 'Future'
  private canceler?: Canceler

  constructor(executor: Executor<T>, canceler?: Canceler) {
    super((resolve, reject) => {
      const result = executor(resolve, reject)!

      if (!canceler && typeof result === 'function') {
        canceler = result
      }

      return result
    })

    this.canceler = canceler
  }

  then<TResult1 = T, TResult2 = never>(
    onfulfilled?: ((value: T) => MaybePromise<TResult1>) | undefined | null,
    onrejected?: ((reason: any) => MaybePromise<TResult2>) | undefined | null,
  ): Future<TResult1 | TResult2> {
    let callbackPromiseWithCancel: PromiseWithCancel<any> | undefined

    const onFulfilled = (value: T): MaybePromise<TResult1> => {
      this.canceler = undefined

      if (!onfulfilled) {
        return value as any
      }

      const nextValue = onfulfilled(value)

      if (Future.isCancellable(nextValue)) {
        callbackPromiseWithCancel = nextValue
      }

      return nextValue
    }

    const onRejected = (reason: any): MaybePromise<TResult2> => {
      this.canceler = undefined

      if (!onrejected) {
        return Promise.reject(reason)
      }

      const nextValue = onrejected(reason)

      if (Future.isCancellable(nextValue)) {
        callbackPromiseWithCancel = nextValue
      }

      return nextValue
    }

    const result = super.then(onFulfilled, onRejected) as Future<TResult1 | TResult2>
    result.canceler = () => {
      this.cancel()
      callbackPromiseWithCancel?.cancel()
    }

    return result
  }

  cancel(reason?: any) {
    if (this.canceler) {
      this.canceler(reason)
      this.canceler = undefined
    }
  }

  map<TResult, U = T extends any[] ? T[number] : never>(
    callback: (value: U) => MaybePromise<TResult>,
  ): Future<TResult[]> {
    return this.then((value) => {
      if (!Array.isArray(value)) {
        throw new TypeError('Value is not an array')
      }

      return Future.all(value.map(callback))
    })
  }

  filter<U = T extends any[] ? T[number] : never>(
    predicate: (value: U) => MaybePromise<boolean>,
  ): Future<T> {
    return this.then(async (value) => {
      if (!Array.isArray(value)) {
        throw new TypeError('Value is not an array')
      }

      const values = await this.map(predicate)

      return value.filter((_, i) => values[i]) as T
    })
  }

  forEach<U = T extends any[] ? T[number] : never>(
    callback: (value: U, index: number, array: T) => MaybePromise<unknown>,
  ): Future<void> {
    return this.then(async (value) => {
      if (!Array.isArray(value)) {
        throw new TypeError('Value is not an array')
      }

      for (const [i, item] of value.entries()) {
        await Promise.resolve(callback(item, i, value))
      }
    })
  }

  timeout(ms: number): Future<T> {
    let timer: ReturnType<typeof setTimeout> | undefined
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let self: Future<T> = this

    if (this.canceler) {
      timer = setTimeout(this.cancel.bind(this), ms)
    } else {
      self = Future.race([
        this,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new TimeoutError()), ms)
        }),
      ])
    }

    return self.finally(() => clearTimeout(timer))
  }

  // static get [Symbol.species]() {
  //   return Promise
  // }

  static isCancellable<T>(value: unknown): value is PromiseWithCancel<T> {
    return (
      typeof value === 'object' &&
      typeof (value as { then?: unknown }).then === 'function' &&
      typeof (value as { cancel?: unknown }).cancel === 'function'
    )
  }

  private static makeCanceler(value: unknown) {
    return function cancel() {
      if (!Array.isArray(value)) {
        Future.isCancellable(value) && value.cancel()
        return
      }

      for (const item of value) {
        Future.isCancellable(item) && item.cancel()
      }
    }
  }

  static withCancel<T extends Promise<any>>(value: T, canceler?: Canceler): Future<Awaited<T>> {
    return new Future(value.then.bind(value), canceler)
  }

  static all<T>(values: Iterable<T | PromiseLike<T>>): Future<Awaited<T>[]> {
    return Future.withCancel(Promise.all(values), Future.makeCanceler(values))
  }

  static allSettled<T>(values: Iterable<T | PromiseLike<T>>): Future<PromiseSettledResult<Awaited<T>>[]> {
    return Future.withCancel(Promise.allSettled(values), Future.makeCanceler(values))
  }

  static race<T>(values: Iterable<T | PromiseLike<T>>): Future<Awaited<T>> {
    return Future.withCancel(Promise.race(values), Future.makeCanceler(values))
  }

  static any<T>(values: Iterable<T | PromiseLike<T>>): Future<Awaited<T>> {
    return Future.withCancel(Promise.any(values), Future.makeCanceler(values))
  }
}

const FutureConstructor: FutureConstructor = Future as any as FutureConstructor

export { FutureConstructor as Future }
