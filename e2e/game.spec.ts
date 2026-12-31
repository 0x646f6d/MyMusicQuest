import { expect, test } from '@playwright/test';

for (const layout of ['Tisch (Teams sitzen gegenüber)', 'Klassisch']) {
  test(`plays a complete game without audio (${layout})`, async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'MyMusicQuest' })).toBeVisible();
    await expect(page.getByText(/^(\d+) Lieder verfügbar, davon \1 /)).toBeVisible();

    await page.getByLabel('Team 1').fill('Füchse');
    await page.getByLabel('Team 2').fill('Eulen');
    for (let i = 0; i < 7; i++)
      await page.getByRole('button', { name: 'weniger', exact: true }).click();
    await expect(page.locator('.stepper output').first()).toHaveText('3');
    await expect(page.locator('.stepper output').nth(1)).toHaveText('3');
    await page.getByRole('button', { name: 'Ohne Ton' }).click();
    // small pool so the game ends at the latest when it runs out of songs
    const count = page.getByText(/Lieder verfügbar/);
    const all = await count.textContent();
    await page.getByRole('button', { name: '50er' }).click();
    await expect(count).not.toHaveText(all!);
    await page.getByRole('button', { name: layout }).click();
    await page.getByRole('button', { name: 'Spiel starten' }).click();

    // opening: Füchse claim the first song, Eulen play next
    await page.getByRole('button', { name: 'Füchse wusste es' }).click();
    await expect(page.getByText('Füchse bekommt die erste Karte!')).toBeVisible();
    await page.getByRole('button', { name: 'Weiter' }).first().click();
    await expect(page.getByText('Eulen ist dran')).toBeVisible();

    // first placement on an empty timeline is always correct
    await page.getByRole('button', { name: 'Hier einordnen' }).click();
    await expect(page.getByText('Richtig! Eulen behält die Karte.')).toBeVisible();

    // bonus token for naming title and artist, once per team and song
    const bonus = page.getByRole('button', { name: /Titel & Interpret gewusst/ });
    await expect(bonus).toHaveCount(2);
    await page.locator('button.team-0', { hasText: 'Titel & Interpret gewusst' }).click();
    await expect(bonus).toHaveCount(1);
    await expect(page.getByText('+1 Jeton!')).toBeVisible();
    await expect(page.getByText('✋ 4')).toBeVisible();

    // "Menü" leaves without a confirmation dialog, the game can be resumed
    await page.getByRole('button', { name: 'Menü' }).click();
    await page.getByRole('button', { name: 'Spiel fortsetzen' }).click();
    await expect(page.getByText('✋ 4')).toBeVisible();

    let challenged = false;
    for (let i = 0; i < 200; i++) {
      if (
        await page
          .getByText(/gewinnt!|Unentschieden!/)
          .first()
          .isVisible()
      )
        break;
      const next = page.getByRole('button', { name: 'Weiter' }).first();
      const challenge = page.getByRole('button', { name: /Einspruch!/ });
      const reveal = page.getByRole('button', { name: 'Aufdecken' });
      if (await next.isVisible()) await next.click();
      else if (!challenged && (await challenge.isVisible())) {
        // the other team challenges once, picking a gap in the active team's timeline
        challenged = true;
        await challenge.click();
        const own = page.locator('.half', { has: page.locator('.challenge-head') });
        const timeline = (await own.isVisible()) ? own : page.locator('.timeline-row.main');
        await timeline.locator('.gap').first().click();
        await expect(
          page.getByText(/Einspruch erfolgreich|Einspruch abgewiesen|Beide falsch/).first(),
        ).toBeVisible();
        await expect(page.getByText('✋ 2')).toBeVisible();
      } else if (await reveal.isVisible()) await reveal.click();
      else await page.locator('.gap').first().click();
    }
    await expect(page.getByText(/gewinnt!|Unentschieden!/).first()).toBeVisible();
    expect(challenged).toBe(true);
    await expect(page.locator('canvas.fireworks')).toBeAttached();

    // reload keeps the finished game, "Neues Spiel" returns to setup
    await page.reload();
    await expect(page.getByText(/gewinnt!|Unentschieden!/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Neues Spiel' }).click();
    await expect(page.getByRole('button', { name: 'Spiel starten' })).toBeVisible();
    await expect(page.getByLabel('Team 1')).toHaveValue('Füchse');
  });
}

test('toggles fullscreen', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Vollbild', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Vollbild beenden' })).toBeVisible();
  expect(await page.evaluate('document.fullscreenElement !== null')).toBe(true);
  await page.getByRole('button', { name: 'Vollbild beenden' }).click();
  await expect(page.getByRole('button', { name: 'Vollbild', exact: true })).toBeVisible();
});

for (const count of [3, 4]) {
  for (const layout of ['Tisch (Teams sitzen gegenüber)', 'Klassisch']) {
    test(`plays a complete game with ${count} teams (${layout})`, async ({ page }) => {
      const names = ['Füchse', 'Eulen', 'Dachse', 'Luchse'].slice(0, count);
      await page.goto('./');
      await page.getByRole('button', { name: `${count} Teams` }).click();
      for (const [i, name] of names.entries()) await page.getByLabel(`Team ${i + 1}`).fill(name);
      for (let i = 0; i < 7; i++)
        await page.getByRole('button', { name: 'weniger', exact: true }).click();
      await page.getByRole('button', { name: 'Ohne Ton' }).click();
      await page.getByRole('button', { name: '50er' }).click();
      await page.getByRole('button', { name: layout }).click();
      await page.getByRole('button', { name: 'Spiel starten' }).click();

      // the opening goes to the last team, then every other team places its first card in turn
      const last = names[count - 1];
      await page.getByRole('button', { name: `${last} wusste es` }).click();
      await page.getByRole('button', { name: 'Weiter' }).first().click();
      for (const name of names.slice(0, -1)) {
        await expect(page.getByText(`${name} ist dran`).first()).toBeVisible();
        await page.getByRole('button', { name: 'Hier einordnen' }).click();
        await page.getByRole('button', { name: 'Weiter' }).first().click();
      }

      // the last team challenges, picking a gap in the active team's timeline
      await expect(page.getByText(`${last} ist dran`).first()).toBeVisible();
      await page.locator('.gap').first().click();
      const challenge = page.getByRole('button', { name: /Einspruch!/ });
      await expect(challenge).toHaveCount(count - 1);
      await challenge.last().click();
      await expect(challenge).toHaveCount(0);
      await page.locator('.gap').first().click();
      await expect(page.getByText('✋ 2')).toHaveCount(1);

      const end = page.getByText(/gewinnt!|Unentschieden!/).first();
      for (let i = 0; i < 300 && !(await end.isVisible()); i++) {
        const next = page.getByRole('button', { name: 'Weiter' }).first();
        const reveal = page.getByRole('button', { name: 'Aufdecken' });
        if (await next.isVisible()) await next.click();
        else if (await reveal.isVisible()) await reveal.click();
        else await page.locator('.gap').first().click();
      }
      await expect(end).toBeVisible();
    });
  }
}
