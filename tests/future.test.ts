import { describe, expect, it } from 'vitest'
import { Future } from '../src/future.js'
import { TimeoutError } from '../src/errors.js'

function wait(ms: number) {
  return new Future((resolve) => setTimeout(resolve, ms))
}

function createCancellable(value: string): Future<string> {
  return new Future((resolve, reject) => {
    const timer = setTimeout(() => resolve(value), 100)

    return () => {
      clearTimeout(timer)
      reject(new Error(value))
    }
  })
}

describe('Future', () => {
  it('creates promise', async () => {
    const value = 'Hello World'
    const promise = new Future((resolve) => resolve(value))

    expect(promise)
      .instanceOf(Promise)
    expect(Future.isCancellable(promise))
      .toBe(true)
    await expect(promise).resolves.toBe(value)
  })

  it('returns future', async () => {
    expect(Future.resolve())
      .instanceOf(Future)
    expect(Future.try(() => 1))
      .toBeInstanceOf(Future)

    const reject = Future.reject()
    expect(reject)
      .instanceOf(Future)
    await expect(reject).rejects.toBeUndefined()

    expect(Future.race([Future.resolve(1)]))
      .toBeInstanceOf(Future)
  })

  it('cancels promise', async () => {
    const value = 'Hello World'
    const promise = createCancellable(value)

    setTimeout(() => promise.cancel(), 0)

    await expect(promise).rejects.toThrow(value)
  })

  it('cancels chained promise', async () => {
    const value = 'Hello World'
    const promise1 = createCancellable(value)
      .then(() => createCancellable(`result: ${value}`))

    promise1.cancel()

    await expect(promise1).rejects.toThrow(value)

    const promise2 = createCancellable(value)
      .then(() => createCancellable(`result: ${value}`))

    await wait(100)

    promise2.cancel()

    await expect(promise2).rejects.toThrow(`result: ${value}`)
  })

  it('converts existing promise', async () => {
    const value = 'Hello World'
    let reject: (reason: any) => void
    const promise = new Promise((_, _reject) => {
      reject = _reject
    })

    const cancellable = Future.withCancel(promise, () => reject(new Error(value)))
    cancellable.cancel()

    await expect(promise).rejects.toThrow(value)
    await expect(cancellable).rejects.toThrow(value)
  })

  it('timeouts future', async () => {
    const timeout = new Future((resolve) => setTimeout(resolve, 200))
      .timeout(100)
    const resolves = new Future((resolve) => setTimeout(resolve, 100))
      .timeout(200)

    await expect(timeout).rejects.toThrow(TimeoutError)
    await expect(resolves).resolves.toBeUndefined()
  })

  it('returns result', async () => {
    const value = 'test'
    const success = new Future<string>((resolve) => resolve(value)).result()
    const error = new Future<string>((_, reject) => reject(new Error(value))).result()

    await expect(success).resolves.toMatchObject([value, null])
    await expect(error).resolves.toMatchObject([null, new Error(value)])
  })
})
