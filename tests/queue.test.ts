/* eslint-disable max-lines-per-function */
import { describe, expect, it, vi } from 'vitest'
import { Queue } from '../src/queue.js'

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

function deferred<T>(value: T, ms = 10): () => Promise<T> {
  return () => wait(ms).then(() => value)
}

describe('Queue', () => {
  it('runs tasks and returns results', async () => {
    const queue = new Queue<number>()
    queue.push(deferred(1)).push(deferred(2))
      .push(deferred(3))

    const results = await queue
    expect(results.map(([v]) => v).sort()).toEqual([1, 2, 3])
  })

  it('processes immediately-resolved promises', async () => {
    const queue = new Queue<string>()
    queue.push(Promise.resolve('a'))
    queue.push(Promise.resolve('b'))

    const results = await queue
    expect(results).toHaveLength(2)
    expect(results.every(([, err]) => err === null)).toBe(true)
  })

  it('captures errors without rejecting', async () => {
    const error = new Error('oops')
    const queue = new Queue<number>()
    queue.push(() => Promise.reject(error))
    queue.push(deferred(42))

    const results = await queue
    expect(results).toHaveLength(2)
    const errored = results.find(([, err]) => err !== null)
    const succeeded = results.find(([v]) => v !== null)
    expect(errored).toEqual([null, error])
    expect(succeeded).toEqual([42, null])
  })

  it('respects concurrency limit', async () => {
    let active = 0
    let maxActive = 0
    const concurrency = 2

    const task = () =>
      new Promise<void>((resolve) => {
        active++
        maxActive = Math.max(maxActive, active)
        setTimeout(() => {
          active--
          resolve()
        }, 10)
      })

    const queue = new Queue({ concurrency })
    for (let i = 0; i < 6; i++) queue.push(task)

    await queue
    expect(maxActive).toBeLessThanOrEqual(concurrency)
  })

  it('pauses and resumes', async () => {
    const spy = vi.fn(() => Promise.resolve(1))
    const queue = new Queue<number>({ autoStart: false })

    queue.push(spy).push(spy)
    await wait(20)
    expect(spy).not.toHaveBeenCalled()

    queue.resume()
    await queue
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('unshift adds task to front', async () => {
    const order: number[] = []
    const queue = new Queue<number>({ concurrency: 1, autoStart: false })

    queue.push(() => Promise.resolve(order.push(1)))
    queue.push(() => Promise.resolve(order.push(2)))
    queue.unshift(() => Promise.resolve(order.push(0)))

    await queue.drain()
    expect(order).toEqual([0, 1, 2])
  })

  it('reports correct size', async () => {
    const queue = new Queue<number>({ concurrency: 1, autoStart: false })
    queue.push(deferred(1)).push(deferred(2))
      .push(deferred(3))

    expect(queue.size).toBe(3)
    await queue.drain()
    expect(queue.size).toBe(3)
  })

  it('isIdle reflects processing state', async () => {
    const queue = new Queue<number>({ concurrency: 1 })
    expect(queue.isIdle).toBe(true)

    queue.push(deferred(1, 20))
    await wait(5)
    expect(queue.isIdle).toBe(false)

    await queue.drain()
    expect(queue.isIdle).toBe(true)
  })

  it('kill drains in-flight tasks and discards pending', async () => {
    const completed: number[] = []
    const queue = new Queue({ concurrency: 1 })

    // First task starts immediately (in-flight)
    queue.push(() => wait(20).then(() => completed.push(1)))
    // These stay pending while concurrency=1 is occupied
    queue.push(() => Promise.resolve(completed.push(2)))
    queue.push(() => Promise.resolve(completed.push(3)))

    const results = await queue.kill()

    // In-flight task finished, pending tasks were discarded
    expect(completed).toEqual([1])
    expect(results).toHaveLength(1)
  })

  it('drain resolves even with no tasks', async () => {
    const queue = new Queue()
    const results = await queue.drain()
    expect(results).toEqual([])
  })

  it('handles unlimited concurrency', async () => {
    const started: number[] = []
    const queue = new Queue<number>()

    for (let i = 0; i < 5; i++) {
      const n = i
      queue.push(() => new Promise<number>((resolve) => {
        started.push(n)
        setTimeout(() => resolve(n), 10)
      }))
    }

    await queue
    expect(started).toHaveLength(5)
  })
})
