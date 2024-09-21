export class Timeout extends Error {
  constructor(message = 'Promise timeout.') {
    super(message)
  }
}

export class Cancellation extends Error {
  constructor(message = 'Promise canceled.') {
    super(message)
  }
}
