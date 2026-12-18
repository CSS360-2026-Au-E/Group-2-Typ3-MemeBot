import { expect } from "chai";
import { PermissionFlagsBits } from "discord.js";
import { DM_ROLE, isDM, needsDM } from "../src/scribe/permissions";

// A pretend server member with the given role names.
const member = (roles = [], { admin = false } = {}) => ({
  roles: { cache: roles.map((name) => ({ name })) },
  permissions: { has: (flag) => admin && flag === PermissionFlagsBits.Administrator },
});

describe("permissions", () => {
  it("uses the DM role by default", () => {
    expect(DM_ROLE).to.equal("DM");
  });

  it("counts someone with the DM role as the DM", () => {
    expect(isDM(member(["Player", "DM"]))).to.equal(true);
  });

  it("doesn't count someone without the DM role", () => {
    expect(isDM(member(["Player"]))).to.equal(false);
    expect(isDM(member([]))).to.equal(false);
  });

  it("counts server admins so the owner can't lock themselves out", () => {
    expect(isDM(member([], { admin: true }))).to.equal(true);
  });

  it("doesn't crash when there is no member (like in a DM channel)", () => {
    expect(isDM(undefined)).to.equal(false);
    expect(isDM({})).to.equal(false);
  });

  it("only locks the commands that record or read sessions", () => {
    expect(needsDM("start-recording")).to.equal(true);
    expect(needsDM("end-recording")).to.equal(true);
    expect(needsDM("ask")).to.equal(true);
    expect(needsDM("search")).to.equal(true);
    expect(needsDM("status")).to.equal(false);
    expect(needsDM("recap")).to.equal(false);
    expect(needsDM("stop-music")).to.equal(false);
  });
});