// The demo project that `npm run seed` creates (see scripts/seed.js).
//
// It goes through the same store functions as the web pages, so the demo data
// is saved by exactly the SQL the app itself uses. Nothing here writes a
// status: the statuses on the board follow from the step results below.
//
// What the sprint board shows afterwards (Sprint 1):
//   Verified           Log in with e-mail and password
//   Failed             Lock the account after 5 wrong passwords
//   Waiting for tests  Reset a forgotten password      (run started, not finished)
//   Waiting for tests  Send money to a saved recipient (test never run)
//   No tests           Daily transfer limit
const DEMO_PROJECT_NAME = 'Mobile Banking App';

// Creates one test case with its steps and its requirement links.
// steps: a list of [action, expected result] pairs, in order.
async function addTestCase(store, projectId, { title, description, covers, steps }) {
  const testCaseId = await store.createTestCase(projectId, { title, description });
  for (const [action, expected] of steps) {
    await store.addStep(testCaseId, { action, expected });
  }
  await store.setTestCaseRequirements(testCaseId, covers);
  return testCaseId;
}

// Starts a run and records one result per step, in step order.
// results: 'pass' or 'fail' for each step; a shorter list leaves the last
// steps open, which is how a run that is still in progress looks.
async function addRun(store, testCaseId, results, failNote = '') {
  const runId = await store.startRun(testCaseId);
  const stepResults = await store.listStepResults(runId);
  for (const [index, result] of results.entries()) {
    const note = result === 'fail' ? failNote : '';
    await store.setStepResult(runId, stepResults.at(index).id, { result, note });
  }
}

// Creates the demo project and returns { projectId, created }.
// Running it twice does not create a second copy: created is then false.
async function createDemoProject(store) {
  const existing = (await store.listProjects()).find((project) => project.name === DEMO_PROJECT_NAME);
  if (existing) {
    return { projectId: existing.id, created: false };
  }

  const projectId = await store.createProject({
    name: DEMO_PROJECT_NAME,
    description: 'Demo data: a banking app with three epics, two sprints and tests in every state.',
  });

  // ---------- Epics (Manager / PM) ----------
  const login = await store.createEpic(projectId, {
    title: 'Login and security',
    description: 'Customers reach their accounts safely.',
    priority: 'high',
  });
  const transfers = await store.createEpic(projectId, {
    title: 'Money transfers',
    description: 'Sending money to other accounts.',
    priority: 'medium',
  });
  const notifications = await store.createEpic(projectId, {
    title: 'Notifications',
    description: 'Keeping the customer informed.',
    priority: 'low',
  });

  // ---------- Requirements (Business analyst) ----------
  const logIn = await store.createRequirement(login, {
    title: 'Log in with e-mail and password',
    description: 'A registered customer opens the app and logs in.',
    acceptance_criteria:
      '- A correct e-mail and password open the home page.\n- A wrong password shows an error and keeps the customer on the login page.',
  });
  const lockAccount = await store.createRequirement(login, {
    title: 'Lock the account after 5 wrong passwords',
    description: 'Protects accounts against password guessing.',
    acceptance_criteria:
      '- After the 5th wrong password the account is locked for 15 minutes.\n- A locked account cannot log in, even with the correct password.',
  });
  const resetPassword = await store.createRequirement(login, {
    title: 'Reset a forgotten password',
    description: '',
    acceptance_criteria:
      '- The customer receives a reset link by e-mail.\n- The link works once and expires after 30 minutes.',
  });
  const sendMoney = await store.createRequirement(transfers, {
    title: 'Send money to a saved recipient',
    description: '',
    acceptance_criteria:
      '- The amount leaves the balance at once.\n- The transfer appears at the top of the transaction list.',
  });
  const dailyLimit = await store.createRequirement(transfers, {
    title: 'Daily transfer limit',
    description: 'No tests have been written for this one yet.',
    acceptance_criteria: '- Transfers above 50,000 TL in one day are refused with a clear message.',
  });
  const transferNotification = await store.createRequirement(notifications, {
    title: 'Notify the customer after each transfer',
    description: '',
    acceptance_criteria: '- A push notification with the amount arrives within 10 seconds.',
  });

  // ---------- Test cases (QA analyst) ----------
  const validLogin = await addTestCase(store, projectId, {
    title: 'Valid login',
    description: 'The happy path.',
    covers: [logIn],
    steps: [
      ['Open the app', 'The login page is shown'],
      ['Type a registered e-mail and its password', ''],
      ['Press "Log in"', 'The home page opens with the account balance'],
    ],
  });
  // One test case can cover more than one requirement (FR-10).
  const wrongPassword = await addTestCase(store, projectId, {
    title: 'Wrong password is rejected',
    description: '',
    covers: [logIn, lockAccount],
    steps: [
      ['Type a registered e-mail and a wrong password', ''],
      ['Press "Log in"', 'An error is shown and the login page stays open'],
    ],
  });
  const accountLock = await addTestCase(store, projectId, {
    title: 'Account locks after 5 wrong passwords',
    description: '',
    covers: [lockAccount],
    steps: [
      ['Enter a wrong password 5 times', 'The 5th attempt shows "Account locked"'],
      ['Enter the correct password', 'Login is refused'],
      ['Wait 15 minutes and enter the correct password', 'The home page opens'],
    ],
  });
  const resetLink = await addTestCase(store, projectId, {
    title: 'Password reset link',
    description: '',
    covers: [resetPassword],
    steps: [
      ['Press "Forgot password" and enter the e-mail', 'A confirmation is shown'],
      ['Open the link in the e-mail', 'The new password page opens'],
      ['Open the same link a second time', 'The link is refused'],
    ],
  });
  await addTestCase(store, projectId, {
    title: 'Transfer to a saved recipient',
    description: 'Written, not run yet.',
    covers: [sendMoney],
    steps: [
      ['Choose a saved recipient and enter 100 TL', ''],
      ['Confirm the transfer', 'The balance is 100 TL lower'],
      ['Open the transaction list', 'The transfer is the first row'],
    ],
  });

  // ---------- Sprints (Manager / PM) ----------
  const sprint1 = await store.createSprint(projectId, {
    name: 'Sprint 1',
    goal: 'Customers can log in safely and make a first transfer.',
    start_date: '2026-12-08',
    end_date: '2026-12-21',
  });
  for (const requirementId of [logIn, lockAccount, resetPassword, sendMoney, dailyLimit]) {
    await store.addSprintRequirement(sprint1, requirementId);
  }
  await store.setSprintState(sprint1, 'active');

  const sprint2 = await store.createSprint(projectId, {
    name: 'Sprint 2',
    goal: 'Notifications.',
    start_date: '2026-12-22',
    end_date: '2027-01-04',
  });
  await store.addSprintRequirement(sprint2, transferNotification);

  // ---------- Test runs (QA analyst) ----------
  // "Valid login" failed once and passed when it was run again: two rows in
  // its history, and only the latest run counts for the status.
  await addRun(store, validLogin, ['pass', 'pass', 'fail'], 'The home page stayed blank.');
  await addRun(store, validLogin, ['pass', 'pass', 'pass']);
  await addRun(store, wrongPassword, ['pass', 'pass']);
  await addRun(store, accountLock, ['pass', 'fail'], 'Login worked although the account was locked.');
  await addRun(store, resetLink, ['pass']); // in progress: two steps still open

  return { projectId, created: true };
}

module.exports = { DEMO_PROJECT_NAME, createDemoProject };
