import { createMarketHttp, isMarketAction } from "../market/market-http.ts";
import { scopedActionRead } from "./action-read-scope.ts";
import { defaultG1Runtime } from "./g1-runtime.ts";

type Config = Readonly<{
  market?: NonNullable<Parameters<typeof createMarketHttp>[0]>;
  g1?: typeof defaultG1Runtime;
}>;

/** Only explicit server injection enables a provisioned composition. */
export function createDemoHttp(config?: Config) {
  const marketConfig = config?.market;
  const market = createMarketHttp(marketConfig);
  const g1 = config?.g1 ?? defaultG1Runtime;
  return {
    createDemoSession: g1.createDemoSession,
    getAttempt(request: Request) {
      return scopedActionRead(request, { transfer: () => g1.getAttempt(request), market: () => market.getAttempt(request) });
    },
    getOffers: market.getOffers,
    policyImpact: market.policyImpact,
    async preflight(request: Request) {
      return marketConfig && await isMarketAction(request) ? market.preflight(request) : g1.preflight(request);
    },
    async postAction(request: Request) {
      return marketConfig && await isMarketAction(request) ? market.postAction(request) : g1.postAction(request);
    },
    getTransaction(request: Request, hash: string) {
      return scopedActionRead(request, {
        transfer: () => g1.getTransaction(request, hash), market: () => market.getTransaction(request, hash),
      });
    },
  };
}

export const defaultDemoHttp = createDemoHttp();
