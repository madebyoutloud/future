export class TimeoutError extends Error {
  constructor(message = 'Promise timeout.') {
    super(message)
  }
}

export class CancellationError extends Error {
  constructor(message = 'Promise cancelled.') {
    super(message)
  }
}

export const errors = {
  TimeoutError,
  CancellationError,
}
