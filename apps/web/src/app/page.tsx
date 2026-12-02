import { connection } from "next/server";
import type { WorkspaceSection } from "../components/shell/AppShell";
import { TransferWorkbench } from "../components/transfer/TransferWorkbench";
import { PublicTransfer } from "../components/integration/PublicTransfer";

interface HomeProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function parseInitialSection(value: string | string[] | undefined): WorkspaceSection {
  if (
    value === "intro" ||
    value === "home" ||
    value === "transfer" ||
    value === "market" ||
    value === "activity" ||
    value === "policies" ||
    value === "reserve" ||
    value === "economics" ||
    value === "evidence"
  ) {
    return value;
  }
  if (value === "rules") {
    return "policies";
  }
  return "intro";
}

export default async function Home({ searchParams }: HomeProps) {
  await connection();
  const params = await searchParams;
  const initialSection = parseInitialSection(params.view);
  const fixturePublicSurface =
    process.env.LAPLACE_TEST_FIXTURES === "1" && params.surface === "public";

  if (
    fixturePublicSurface ||
    process.env.LAPLACE_TEST_FIXTURES !== "1" ||
    process.env.LAPLACE_G1_MODE === "real"
  ) {
    return (
      <PublicTransfer
        operational={process.env.LAPLACE_G1_MODE === "real" || fixturePublicSurface}
        initialSection={initialSection}
      />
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

  return (
    <TransferWorkbench
      initialSnapshot={{ session, initialPreflight }}
      initialSection={initialSection}
    />
  );
}
