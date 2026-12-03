import { connection } from "next/server";
import type { WorkspaceSection } from "../components/shell/AppShell";
import { TransferWorkbench } from "../components/transfer/TransferWorkbench";
import { PublicTransfer } from "../components/integration/PublicTransfer";
import { parsePassportId } from "../components/passport/passportLinks";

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
  if (params.view === "passport") {
    const id = parsePassportId(params.operation) ?? "g2-0712";
    const [{ CompliancePassport }, { loadPassport }] = await Promise.all([
      import("../components/passport/CompliancePassport"),
      import("../components/passport/passportData"),
    ]);
    return <CompliancePassport key={id} passport={loadPassport(id)} />;
  }
  const initialSection = parseInitialSection(params.view);
  const blockedRoute = initialSection === "transfer" && params.recipient === "blocked-jurisdiction";
  const passportStudy = initialSection === "policies" ? parsePassportId(params.fromPassport) : undefined;
  const fixturePublicSurface =
    process.env.LAPLACE_TEST_FIXTURES === "1" && params.surface === "public";

  if (
    fixturePublicSurface ||
    blockedRoute ||
    process.env.LAPLACE_TEST_FIXTURES !== "1" ||
    process.env.LAPLACE_G1_MODE === "real"
  ) {
    return (
      <PublicTransfer
        operational={process.env.LAPLACE_G1_MODE === "real" || fixturePublicSurface}
        initialSection={initialSection}
        initialRole={blockedRoute ? "blocked-jurisdiction" : undefined}
        passportStudy={passportStudy}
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
      passportStudy={passportStudy}
      initialSection={initialSection}
    />
  );
}
