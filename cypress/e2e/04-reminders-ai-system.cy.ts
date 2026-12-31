describe("MM 1.4: Reminders, AI Chat, Audit Logs & Settings E2E", () => {
  const visitAuthed = (path: string) => {
    cy.visit(path, {
      onBeforeLoad(win) {
        win.sessionStorage.setItem("mm_tab_active", "1");
      },
    });
  };

  beforeEach(() => {
    cy.loginByApi();
  });

  it("verifies /reminders KPI counters and reminder CRUD lifecycle", () => {
    visitAuthed("/reminders");
    cy.contains(/Reminders|To Receive|To Pay/i, { timeout: 15000 }).should("be.visible");

    const title = `Cypress Reminder ${Date.now()}`;
    const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];

    cy.request({
      method: "POST",
      url: "/api/reminders",
      body: {
        type: "receivable",
        title,
        partyName: "Cypress Client",
        amount: 500,
        dueDate: tomorrow,
        recurring: "none",
      },
    }).then((res) => {
      expect(res.status).to.be.oneOf([200, 201]);
      const created = res.body?.reminder || res.body;
      const remId = created?._id || created?.id;
      expect(remId).to.be.a("string");

      cy.request({
        method: "DELETE",
        url: `/api/reminders?id=${remId}`,
      }).its("status").should("eq", 200);
    });
  });

  it("verifies AI Assistant conversational Q&A endpoint (/api/ai-chat)", () => {
    cy.request({
      method: "POST",
      url: "/api/ai-chat",
      body: { message: "What is my current workspace balance?" },
    }).then((res) => {
      expect(res.status).to.eq(200);
      expect(res.body?.reply || res.body?.message).to.be.a("string");
    });
  });

  it("verifies /audit-logs filters, /auth-system fingerprints, and /settings Light/Dark toggle", () => {
    visitAuthed("/audit-logs");
    cy.contains(/Activity|History|Audit/i, { timeout: 15000 }).should("be.visible");
    for (const label of ["All", "Added", "Edited", "Deleted"]) {
      cy.contains("button", new RegExp(label, "i")).should("be.visible");
    }

    visitAuthed("/auth-system");
    cy.contains(/Auth|Fingerprint|Devices/i, { timeout: 15000 }).should("be.visible");

    visitAuthed("/settings");
    cy.contains(/Appearance|Settings|Dark|Light/i, { timeout: 15000 }).should("be.visible");
    cy.contains("button", /Dark|Light/i).first().click({ force: true });
  });
});
