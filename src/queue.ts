interface QueueOptions {
  concurrency: number
  autoStart: boolean
}

type QueueItem<T> = Promise<T> | (() => Promise<T>)
type Result<T> = [T, null] | [null, any]

export class Queue<T = unknown> {
  private options: QueueOptions
  private pending: QueueItem<T>[] = []
  private processing: Promise<Result<T>>[] = []
  private results: Result<T>[] = []
  private isPaused: boolean

  constructor(options: Partial<QueueOptions> = {}) {
    this.options = {
      concurrency: options.concurrency ?? Number.POSITIVE_INFINITY,
      autoStart: options.autoStart ?? true,
    }

    this.isPaused = !this.options.autoStart
  }

  get size() {
    return this.pending.length + this.processing.length + this.results.length
  }

  get isIdle() {
    return this.processing.length === 0
  }

  private insert(item: QueueItem<T>, index: number) {
    if (item instanceof Promise) {
      this.process(item)
      return
    }

    this.pending.splice(index, 0, item)
    this.next()
  }

  push(item: QueueItem<T>) {
    this.insert(item, this.pending.length)
    return this
  }

  unshift(item: QueueItem<T>) {
    this.insert(item, 0)
    return this
  }

  resume() {
    this.isPaused = false
    this.next()
  }

  pause() {
    this.isPaused = true
  }

  async drain() {
    this.resume()

    while (this.processing.length > 0) {
      await Promise.all(this.processing)
    }

    return this.results
  }

  async kill() {
    this.pending = []
    await this.drain()

    return this.results
  }

  then<TResult1 = Result<T>[], TResult2 = never>(
    resolve?: ((value: Result<T>[]) => TResult1 | PromiseLike<TResult1>) | null,
    reject?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.drain().then(resolve, reject)
  }

  private next() {
    if (this.isPaused) return

    while (this.processing.length < this.options.concurrency && this.pending.length > 0) {
      const item = this.pending.shift()!
      this.process(item)
    }
  }

  private process(item: QueueItem<T>) {
    const promise: Promise<Result<T>> = (item instanceof Promise ? item : item())
      .then((value) => [value, null] as Result<T>)
      .catch((error) => [null, error] as Result<T>)

    this.processing.push(promise)
    promise.then((value) => this.complete(promise, value))
  }

  private complete(promise: Promise<Result<T>>, value: Result<T>) {
    const index = this.processing.indexOf(promise)
    if (index === -1) return

    this.processing.splice(index, 1)
    this.results.push(value)
    this.next()
  }
}
