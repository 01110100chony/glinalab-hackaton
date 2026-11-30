import { createG1Admission } from "../../packages/server/src/session/g1-admission.ts";

const key = Buffer.alloc(32, 7).toString("base64url");
const fixtureOrigin = "https://demo.test";

export function fixtureAdmission(instanceIds: string[], origin = fixtureOrigin) {
  return createG1Admission({ key, origin, publicInstanceIds: instanceIds, maxAcquisitions: 100, windowMs: 60000 });
}

export function fixtureAdmissionEnv(instanceIds: string[], origin = fixtureOrigin) {
  return {
    LAPLACE_G1_ADMISSION_KEY: key,
    LAPLACE_G1_PUBLIC_ORIGIN: origin,
    LAPLACE_G1_PUBLIC_INSTANCE_IDS: instanceIds.join(","),
    LAPLACE_G1_MAX_ACQUISITIONS: "100",
    LAPLACE_G1_ACQUISITION_WINDOW_MS: "60000",
  };
}

export function fixtureChallenge(origin = fixtureOrigin) {
  const response = fixtureAdmission(["fixture"], origin).challenge(new Request(origin + "/api/demo-sessions"));
  return response.headers.get("set-cookie")!.split(";")[0];
}

export function fixtureAdmissionHeaders(cookie: string, origin = fixtureOrigin) {
  return { origin, "content-type": "application/json", "x-lapllace-intent": "start-transaction", cookie };
}
