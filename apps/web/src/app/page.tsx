import { createFixtureTransferGateway } from "../components/integration/transferFixtures";
import { TransferWorkbench } from "../components/transfer/TransferWorkbench";

export default async function Home() {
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
