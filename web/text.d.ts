type Plain =
  | "connect.one"
  | "connect.open"
  | "connect.three"
  | "connect.title"
  | "connect.two"
  | "me.signOut"
  | "welcome.google"
  | "welcome.invite"
  | "welcome.lead"
  | "welcome.privacy"
  | "welcome.title";

/** Wording by key. Only the plain sentences the service itself shows are described here. */
export const TEXT: Record<"zh" | "en", Record<Plain, string>>;
