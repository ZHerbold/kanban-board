// The PDF's two-laptop test, automated: two separate browsers, two accounts, one board.
// Creates throwaway accounts in the Supabase project from .env.local.
import {test, expect, type Page} from '@playwright/test';

const run = Date.now().toString(36);
const password = `pw-${crypto.randomUUID()}`;

async function signUp(page: Page, name: string, email: string) {
  await page.goto('/login');
  await page.getByRole('button', {name: 'New here? Create an account'}).click();
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', {name: 'Create account'}).click();
  await expect(page.getByRole('heading', {name: 'Your boards'})).toBeVisible();
}

const lane = (page: Page, title: string) =>
  page.locator('section.lane', {has: page.getByRole('heading', {name: title, exact: true})});

async function drag(page: Page, from: ReturnType<Page['locator']>, to: ReturnType<Page['locator']>) {
  const a = (await from.boundingBox())!, b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2, {steps: 5});
  await page.mouse.move(b.x + b.width / 2, b.y + 20, {steps: 15});
  await page.mouse.up();
}

test('two laptops: invite a teammate, and a card move shows up live', async ({browser}) => {
  const ana = await (await browser.newContext()).newPage();
  const ben = await (await browser.newContext()).newPage();
  const benEmail = `ben-${run}@kanban-test.dev`;
  await signUp(ana, 'Ana Test', `ana-${run}@kanban-test.dev`);
  await signUp(ben, 'Ben Test', benEmail);

  await ana.getByLabel('Board name').fill(`Two-laptop ${run}`);
  await ana.getByRole('button', {name: 'Create board'}).click();
  await expect(lane(ana, 'To Do')).toBeVisible();
  for (const title of ['Write README', 'Record demo']) {
    await ana.getByLabel('New card in To Do').fill(title);
    await ana.getByLabel('New card in To Do').press('Enter');
    await expect(lane(ana, 'To Do').locator('.card', {hasText: title})).toBeVisible();
  }

  // Before the invite, Ben can't open Ana's board.
  await ben.goto(ana.url());
  await expect(ben.getByText('aren’t a member')).toBeVisible();

  await ana.getByRole('button', {name: 'Team'}).click();
  await ana.getByLabel('Invite a teammate by email').fill(benEmail);
  await ana.getByRole('button', {name: 'Invite', exact: true}).click();
  await expect(ana.getByText(benEmail)).toBeVisible();

  await ben.reload();
  await expect(lane(ben, 'To Do').locator('.card', {hasText: 'Write README'})).toBeVisible();

  // Both have the board open: each sees the other's "here now" pin.
  await expect(ana.getByRole('group', {name: 'Board members, 1 other here now'})).toBeVisible({timeout: 10_000});
  await expect(ben.getByRole('group', {name: 'Board members, 1 other here now'})).toBeVisible({timeout: 10_000});

  // Ana picks up a card; on Ben's screen it lifts off the board with her name on it. Escape puts it back.
  const demo = await lane(ana, 'To Do').locator('.card', {hasText: 'Record demo'}).boundingBox();
  await ana.mouse.move(demo!.x + demo!.width / 2, demo!.y + demo!.height / 2);
  await ana.mouse.down();
  await ana.mouse.move(demo!.x + demo!.width / 2 + 30, demo!.y + demo!.height / 2 + 30, {steps: 5});
  await expect(lane(ben, 'To Do').locator('.card.held', {hasText: 'Record demo'})).toContainText('is moving this', {timeout: 10_000});
  await ana.keyboard.press('Escape');
  await ana.mouse.up();
  await expect(lane(ben, 'To Do').locator('.card.held')).toHaveCount(0, {timeout: 10_000});

  // Ana sets a work-in-progress limit of 1 on To Do, which has 2 cards: both screens warn.
  await ana.getByRole('button', {name: /^2 cards\. Set a card limit/}).first().click();
  await ana.getByLabel('Card limit for To Do, blank for none').fill('1');
  await ana.getByLabel('Card limit for To Do, blank for none').press('Enter');
  await expect(lane(ben, 'To Do').getByRole('button', {name: '2 cards, limit 1, over the limit. Set a card limit'})).toBeVisible({timeout: 10_000});
  await expect(ben.getByRole('progressbar', {name: 'Progress'})).toHaveAttribute('aria-valuetext', '0 of 2 cards done');

  // Ana drags a card to Done; Ben's screen updates with no reload.
  await drag(ana, lane(ana, 'To Do').locator('.card', {hasText: 'Write README'}), lane(ana, 'Done').locator('ol.cards'));
  await expect(lane(ben, 'Done').locator('.card', {hasText: 'Write README'})).toBeVisible({timeout: 10_000});
  await expect(ben.getByRole('progressbar', {name: 'Progress'})).toHaveAttribute('aria-valuetext', '1 of 2 cards done');
  await expect(lane(ben, 'To Do').getByRole('button', {name: '1 card, limit 1. Set a card limit'})).toBeVisible();

  // Drop onto a card to place it above that card.
  await drag(ana, lane(ana, 'To Do').locator('.card', {hasText: 'Record demo'}), lane(ana, 'Done').locator('.card', {hasText: 'Write README'}));
  await expect(lane(ben, 'Done').locator('.card').first()).toHaveText(/Record demo/, {timeout: 10_000});

  // The order is saved in the database, not just on screen.
  await ana.reload();
  await expect(lane(ana, 'Done').locator('.card-title')).toHaveText(['Record demo', 'Write README']);

  // Ana leaves a note and picks yellow paper; Ben sees both with no reload.
  await ana.getByRole('button', {name: 'Edit Write README', exact: true}).click();
  await ana.getByRole('textbox', {name: 'New note'}).fill('Add the schema table');
  await ana.getByRole('button', {name: 'Add note'}).click();
  await expect(ana.locator('.note')).toHaveText(/Add the schema table/);
  await ana.getByRole('radio', {name: 'Yellow'}).check();
  await ana.getByRole('button', {name: 'Save card'}).click();
  const benCard = lane(ben, 'Done').locator('.card', {hasText: 'Write README'});
  await expect(benCard).toContainText('1 note', {timeout: 10_000});
  await expect(benCard).toHaveAttribute('data-color', 'yellow');

  await ben.getByRole('button', {name: 'Activity'}).click();
  await expect(ben.getByText('Ana Test moved "Write README" to Done')).toBeVisible();
  await expect(ben.getByText('Ana Test left a note on "Write README"')).toBeVisible();
});
