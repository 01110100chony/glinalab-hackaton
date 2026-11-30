import { connection } from "next/server";
import { TransferWorkbench } from "../components/transfer/TransferWorkbench";

export default async function Home() {
  await connection();
  if (process.env.NODE_ENV !== "development" && process.env.LAPLACE_TEST_FIXTURES !== "1") {
    return (
      <main>
        <h1>LapLlace</h1>
        <p>A demonstração de transferências está em preparação.</p>
      </main>
    );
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
