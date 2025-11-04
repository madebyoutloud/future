import { describe, expect, it, vi } from 'vitest'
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
    expect(promise).resolves.toBe(value)
  })

  it('returns future', async () => {
    expect(Future.resolve())
      .instanceOf(Future)
    expect(Future.try(() => 1))
      .toBeInstanceOf(Future)

    const reject = Future.reject()
    expect(reject)
      .instanceOf(Future)
    expect(reject).rejects.toBeUndefined()

    expect(Future.race([Future.resolve(1)]))
      .toBeInstanceOf(Future)
  })

  it('cancels promise', async () => {
    const value = 'Hello World'
    const promise = createCancellable(value)

    setTimeout(() => promise.cancel(), 0)

    expect(promise).rejects.toThrow(value)
  })

  it('cancels chained promise', async () => {
    const value = 'Hello World'
    const promise1 = createCancellable(value)
      .then(() => createCancellable(`result: ${value}`))

    promise1.cancel()

    expect(promise1).rejects.toThrow(value)

    const promise2 = createCancellable(value)
      .then(() => createCancellable(`result: ${value}`))

    await wait(100)

    promise2.cancel()

    expect(promise2).rejects.toThrow(`result: ${value}`)
  })

  it('converts existing promise', async () => {
    const value = 'Hello World'
    let reject: (reason: any) => void
    const promise = new Promise((_, _reject) => {
      reject = _reject
    })

    const cancellable = Future.withCancel(promise, () => reject(new Error(value)))
    cancellable.cancel()

    expect(promise).rejects.toThrow(value)
    expect(cancellable).rejects.toThrow(value)
  })

  it('maps future', async () => {
    const input = [1, 2, 3]
    const promise = Future.resolve(input)
      .map(String)

    expect(promise).resolves.toEqual(input.map(String))
  })

  it('filters future', async () => {
    const input = [1, 2, 3]
    const filter = 1
    const promise = Future.resolve(input)
      .filter((value) => value === filter)

    expect(promise).resolves.toEqual(input.filter((value) => value === filter))
  })

  it('loops future', async () => {
    const input = [1, 2, 3]
    const callback = vi.fn()

    await Future.resolve(input)
      .forEach(callback)

    expect(callback)
      .toBeCalledTimes(input.length)
  })

  it('timeouts future', async () => {
    const timeout = new Future((resolve) => setTimeout(resolve, 200))
      .timeout(100)
    const resolves = new Future((resolve) => setTimeout(resolve, 100))
      .timeout(200)

    expect(timeout).rejects.toThrow(TimeoutError)
    expect(resolves).resolves.toBeUndefined()
  })
})
