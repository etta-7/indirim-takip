import { AsyncLocalStorage } from "node:async_hooks";

type Owner = 1 | 2;
const scope = new AsyncLocalStorage<Owner>();

// Existing Telegram and maintenance calls belong to the original account.
export function currentOwner(): Owner {
  return scope.getStore() ?? 1;
}

export function withOwner<T>(owner: Owner, action: () => T): T {
  return scope.run(owner, action);
}
