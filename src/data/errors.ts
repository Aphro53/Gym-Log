/** A problem the user can fix. The message is written for them and shown as is. */
export class UserError extends Error {
  override name = 'UserError';
}
