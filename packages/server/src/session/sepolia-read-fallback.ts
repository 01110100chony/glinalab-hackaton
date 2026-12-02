import { BaseError, ExecutionRevertedError, HttpRequestError, LimitExceededRpcError, RpcRequestError, TimeoutError } from "viem";

const readMethods = new Set([
  "eth_chainId", "eth_blockNumber", "eth_getBlockByNumber", "eth_getBlockByHash",
  "eth_getBalance", "eth_getCode", "eth_getLogs", "eth_call", "eth_estimateGas",
  "eth_getTransactionByHash", "eth_getTransactionCount", "eth_getTransactionReceipt",
]);

type Request = (args: { method: string; params?: readonly unknown[] | object }) => Promise<unknown>;

function canFailOver(error: unknown) {
  if (!(error instanceof BaseError)) return false;
  if (error.walk((cause) => cause instanceof ExecutionRevertedError ||
    cause instanceof RpcRequestError && cause.code === 3 ||
    cause instanceof BaseError && cause.name === "ExecutionRevertedRpcError")) return false;
  return Boolean(error.walk((cause) => {
    if (cause instanceof TimeoutError || cause instanceof LimitExceededRpcError) return true;
    if (cause instanceof HttpRequestError) {
      return cause.status === undefined || [403, 408, 429, 500, 502, 503, 504].includes(cause.status);
    }
    return cause instanceof BaseError &&
      /header not found|unknown block|block not found|missing trie node|historical state|state (?:is )?not available|rate limit|compute units per second|too many requests|temporarily unavailable/i
        .test(cause.shortMessage + " " + (cause.details ?? ""));
  }));
}

function logRangeRejected(error: unknown) {
  return error instanceof BaseError && Boolean(error.walk((cause) => cause instanceof BaseError &&
    /eth_getLogs requests with up to a \d+ block range/i.test(cause.shortMessage + " " + (cause.details ?? ""))));
}

/** Call the original backend once. A verified Sepolia fallback handles unavailable reads and limited log ranges. */
export function withSepoliaReadFallback(primary: Request, fallback: Request): Request {
  let verification: Promise<void> | undefined;
  let logRangeLimited = false;

  async function readFromFallback(args: Parameters<Request>[0]) {
    verification ??= fallback({ method: "eth_chainId" }).then((chain) => {
      if (chain !== "0xaa36a7") throw new Error("RPC de contingência fora da Sepolia.");
    }).catch((error: unknown) => {
      verification = undefined;
      throw error;
    });
    await verification;
    return fallback(args);
  }

  return async (args) => {
    if (args.method === "eth_getLogs" && logRangeLimited) return readFromFallback(args);
    try {
      return await primary(args);
    } catch (error) {
      if (args.method === "eth_getLogs" && logRangeRejected(error)) logRangeLimited = true;
      else if (!readMethods.has(args.method) || !canFailOver(error)) throw error;
      return readFromFallback(args);
    }
  };
}
