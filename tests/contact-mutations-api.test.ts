import { beforeEach, expect, it, vi } from "vitest";

const dependencies = vi.hoisted(() => ({
  session: vi.fn(),
  candidates: vi.fn(),
  merge: vi.fn(),
  split: vi.fn(),
  reject: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: dependencies.session } } }));
vi.mock("@/lib/db/contacts", () => ({
  listMergeCandidates: dependencies.candidates,
  mergeStoredContacts: dependencies.merge,
  splitStoredIdentity: dependencies.split,
  rejectMergeCandidate: dependencies.reject,
  ContactNotFoundError: class ContactNotFoundError extends Error {},
  ContactConflictError: class ContactConflictError extends Error {},
}));

import { GET as getCandidates } from "../app/api/contacts/[id]/merge-candidates/route";
import { POST as merge } from "../app/api/contacts/[id]/merge/route";
import { POST as reject } from "../app/api/contacts/[id]/merge-candidates/[candidateId]/reject/route";
import { POST as split } from "../app/api/contacts/[id]/split/route";

const ids = {
  contactA: "11111111-1111-4111-8111-111111111111",
  contactB: "22222222-2222-4222-8222-222222222222",
  identityB: "33333333-3333-4333-8333-333333333333",
};
const context = <T extends { id: string }>(params: T) => ({ params: Promise.resolve(params) });
const contact = {
  id: ids.contactA,
  displayName: "상대 A",
  identities: [
    { id: "44444444-4444-4444-8444-444444444444", channel: "gmail", displayName: "상대 A" },
  ],
};

beforeEach(() => {
  dependencies.session.mockReset();
  dependencies.candidates.mockReset();
  dependencies.merge.mockReset();
  dependencies.split.mockReset();
  dependencies.reject.mockReset();
  dependencies.session.mockResolvedValue({ user: { id: "user-a" } });
});

it("TC-S47 합친 상대를 조회 가능한 연락처로 반환한다", async () => {
  dependencies.merge.mockResolvedValue(contact);
  const response = await merge(
    new Request(`http://localhost/api/contacts/${ids.contactA}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contactId: ids.contactB }),
    }),
    context({ id: ids.contactA }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ contact });
  expect(dependencies.merge).toHaveBeenCalledWith("user-a", ids.contactA, ids.contactB);
});

it("TC-S48 나눈 상대 두 개를 반환한다", async () => {
  dependencies.split.mockResolvedValue({ contact, splitContact: { ...contact, id: ids.contactB } });
  const response = await split(
    new Request(`http://localhost/api/contacts/${ids.contactA}/split`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identityId: ids.identityB }),
    }),
    context({ id: ids.contactA }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    contact,
    splitContact: { ...contact, id: ids.contactB },
  });
  expect(dependencies.split).toHaveBeenCalledWith("user-a", ids.contactA, ids.identityB);
});

it("TC-S49 후보 조회와 거절을 사용자 범위에 맞춰 처리한다", async () => {
  dependencies.candidates.mockResolvedValue([{ contact, matchedBy: ["displayName"] }]);
  const list = await getCandidates(
    new Request(`http://localhost/api/contacts/${ids.contactA}/merge-candidates`),
    context({ id: ids.contactA }),
  );
  expect(await list.json()).toEqual({
    items: [{ contact, matchedBy: ["displayName"] }],
    limit: 20,
    offset: 0,
    hasMore: false,
  });
  expect(dependencies.candidates).toHaveBeenCalledWith("user-a", ids.contactA, 21, 0);

  const response = await reject(
    new Request(
      `http://localhost/api/contacts/${ids.contactA}/merge-candidates/${ids.contactB}/reject`,
      {
        method: "POST",
      },
    ),
    context({ id: ids.contactA, candidateId: ids.contactB }),
  );
  expect(response.status).toBe(204);
  expect(dependencies.reject).toHaveBeenCalledWith("user-a", ids.contactA, ids.contactB);
});

it("TC-F17 로그인하지 않으면 상대를 변경하지 않는다", async () => {
  dependencies.session.mockResolvedValue(null);
  const response = await merge(
    new Request(`http://localhost/api/contacts/${ids.contactA}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contactId: ids.contactB }),
    }),
    context({ id: ids.contactA }),
  );
  expect(response.status).toBe(401);
  expect(dependencies.merge).not.toHaveBeenCalled();
});

it("TC-F17 잘못된 상대 합치기 본문은 400이다", async () => {
  const response = await merge(
    new Request(`http://localhost/api/contacts/${ids.contactA}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }),
    context({ id: ids.contactA }),
  );
  expect(response.status).toBe(400);
  expect(dependencies.merge).not.toHaveBeenCalled();
});
