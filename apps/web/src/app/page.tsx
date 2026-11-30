import { connection } from "next/server";
import { TransferWorkbench } from "../components/transfer/TransferWorkbench";
import { PublicTransfer } from "../components/integration/PublicTransfer";

export default async function Home() {
  await connection();
  if (process.env.LAPLACE_TEST_FIXTURES !== "1" || process.env.LAPLACE_G1_MODE === "real") {
    return <PublicTransfer operational={process.env.LAPLACE_G1_MODE === "real"} />;
  }

  const { createFixtureTransferGateway } = await import("../components/integration/transferFixtures");
  const gateway = createFixtureTransferGateway();
  const session = await gateway.createSession();
  const initialPreflight = await gateway.preflightTransfer(session, {
    asset: "EURf",
    recipientRole: "approved",
    amountAtoms: "30000000",
    condition: "normal",
  });

  return <TransferWorkbench initialSnapshot={{ session, initialPreflight }} />;
}
