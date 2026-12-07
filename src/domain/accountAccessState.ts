import type { CurrentUser } from "./accounts";

export const isAccountActive = (account: Pick<CurrentUser, "status">) => account.status !== "blocked";
