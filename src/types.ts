export type Canceler = (reason?: any) => void
export type MaybePromise<T> = T | PromiseLike<T>
export type Executor<T> = (
  resolve: (value: MaybePromise<T>) => void,
  reject: (reason?: any) => void,

) => Canceler | any

export type PromiseWithCancel<T> = PromiseLike<T> & { cancel(): void }

export type Result<T> = [T, null] | [null, Error]
