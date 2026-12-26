/** Says no for a reason that the member can understand. They see the message as it is. */
export class Refusal extends Error {
  override readonly name = "Refusal";
}
