import { test, expect } from '@playwright/test';

// Browser-Tests für OASENWERK: Spielstart, Bauen, Panels, Modals, Handel, Speichern, Touch.

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  return errors;
}

async function startGame(page, seed = 4242) {
  await page.goto('/');
  await expect(page.locator('#start-screen')).toBeVisible();
  await page.click('#btn-new');
  await expect(page.locator('#new-game-panel')).toBeVisible();
  await page.fill('#seed-input', String(seed));
  await page.waitForTimeout(450);
  await page.click('#btn-found');
  await expect(page.locator('#game-root')).toBeVisible();
  await page.waitForFunction(() => window.__oasenwerk?.screen === 'game' && !!window.__oasenwerk?.state);
}

// Findet ein Feld, auf dem der Gebäudetyp gebaut werden kann und das (falls möglich) bewässert ist.
async function findBuildTile(page, type) {
  return page.evaluate(async (buildingType) => {
    const app = window.__oasenwerk;
    const s = app.state;
    const actions = await import('/src/game/actions.js');
    const { GRID_W, GRID_H } = await import('/src/game/constants.js');
    const r = app.renderer;
    let fallback = null;
    for (let y = 2; y < GRID_H - 2; y++) {
      for (let x = 2; x < GRID_W - 2; x++) {
        const p = actions.buildPreview(s, buildingType, { x, y, inside: true });
        if (!p || !p.ok) continue;
        const irr = actions.previewIrrigationTiles(s, buildingType, p.ox, p.oy);
        const idx = p.oy * s.map.w + p.ox;
        const w = r.tileToWorld(p.ox + (p.w - 1) / 2, p.oy + (p.h - 1) / 2);
        const pt = r.worldToClient(w.x, w.y);
        const small = r.vw <= 700;
        const inView = small
          ? (pt.x > r.vw * 0.15 && pt.x < r.vw * 0.88 && pt.y > r.vh * 0.38 && pt.y < r.vh * 0.78)
          : (pt.x > 380 && pt.x < r.vw - 80 && pt.y > 180 && pt.y < r.vh - 120);
        if (!inView) continue;
        const cand = { x: pt.x, y: pt.y, ox: p.ox, oy: p.oy, irrigated: irr.has(idx) };
        if (cand.irrigated) return cand;
        if (!fallback) fallback = cand;
      }
    }
    return fallback;
  }, type);
}

test('Startbildschirm, Kartenvorschau und neues Spiel', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.locator('#start-screen')).toBeVisible();
  await expect(page.locator('.logo')).toContainText('Oasen');
  await expect(page.locator('#btn-new')).toBeVisible();

  await page.click('#btn-new');
  await expect(page.locator('#new-game-panel')).toBeVisible();
  await page.waitForTimeout(400);
  const preview = await page.evaluate(() => {
    const c = document.getElementById('map-preview');
    return { w: c.width, h: c.height, name: document.getElementById('map-preview-name').textContent };
  });
  expect(preview.w).toBeGreaterThan(100);
  expect(preview.name).toMatch(/Samen \d+/);

  await page.click('#btn-reroll');
  await page.waitForTimeout(400);
  const seed = await page.inputValue('#seed-input');
  expect(Number(seed)).toBeGreaterThan(0);

  await page.fill('#seed-input', '4242');
  await page.waitForTimeout(450);
  await page.click('#btn-found');
  await expect(page.locator('#game-root')).toBeVisible();
  await page.waitForFunction(() => window.__oasenwerk?.screen === 'game');

  const info = await page.evaluate(() => {
    const a = window.__oasenwerk;
    return {
      pop: a.state.residents.length,
      buildings: a.state.buildings.map((b) => b.type).sort(),
      seed: a.state.seed,
      canvasW: document.getElementById('game-canvas').width,
      canvasH: document.getElementById('game-canvas').height,
      buildOpen: a.ui.buildOpen,
      hatAutosave: !!localStorage.getItem('oasenwerk:v1:slot:auto'),
      resChips: document.querySelectorAll('#resource-strip .res-chip').length,
      dockBtns: document.querySelectorAll('#dock .dock-btn').length,
      buildCards: document.querySelectorAll('#build-list .build-card').length,
    };
  });
  expect(info.pop).toBe(3);
  expect(info.buildings).toEqual(['brunnen', 'dattelpalme', 'dattelpalme', 'lehmhaus', 'oase_deko']);
  expect(info.seed).toBe(4242);
  expect(info.canvasW || info.canvasH).toBeGreaterThan(300);
  expect(info.buildOpen).toBe(true);
  expect(info.hatAutosave).toBe(true);
  expect(info.resChips).toBe(11);
  expect(info.dockBtns).toBe(7);
  expect(info.buildCards).toBeGreaterThanOrEqual(3);
  expect(errors).toEqual([]);
});

test('Bauen per Klick, Rückgängig, Infopanel und Abriss', async ({ page }) => {
  const errors = collectErrors(page);
  await startGame(page);
  await page.keyboard.press('Space'); // pausieren, damit die Ressourcen für die Prüfung exakt bleiben

  // Gemüsebeet aus dem Baumenü wählen
  await page.click('#build-cats [data-cat="anbau"]');
  await page.click('#build-list .build-card[data-build="gemuese"]');
  expect(await page.evaluate(() => window.__oasenwerk.ui.buildType)).toBe('gemuese');

  const target = await findBuildTile(page, 'gemuese');
  expect(target).not.toBeNull();
  expect(target.irrigated).toBe(true);

  const before = await page.evaluate(() => ({ n: window.__oasenwerk.state.buildings.length, clay: window.__oasenwerk.state.res.clay, coins: window.__oasenwerk.state.res.coins }));
  await page.mouse.move(target.x, target.y);
  await page.waitForTimeout(120);
  expect(await page.evaluate(() => !!window.__oasenwerk.ui.preview?.ok)).toBe(true);
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(200);

  const after = await page.evaluate(() => {
    const a = window.__oasenwerk;
    const s = a.state;
    const b = s.buildings[s.buildings.length - 1];
    return { n: s.buildings.length, clay: s.res.clay, coins: s.res.coins, type: b.type, complete: b.complete, undo: s.undoStack.length, buildType: a.ui.buildType };
  });
  expect(after.n).toBe(before.n + 1);
  expect(after.type).toBe('gemuese');
  expect(after.complete).toBe(false);
  expect(after.clay).toBe(before.clay - 2);
  expect(after.coins).toBe(before.coins - 4);
  expect(after.undo).toBe(1);
  expect(after.buildType).toBe('gemuese');

  // Rückgängig per Strg+Z
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(150);
  const undone = await page.evaluate(() => {
    const s = window.__oasenwerk.state;
    return { n: s.buildings.length, clay: s.res.clay, coins: s.res.coins, undo: s.undoStack.length };
  });
  expect(undone.n).toBe(before.n);
  expect(undone.clay).toBe(before.clay);
  expect(undone.coins).toBe(before.coins);
  expect(undone.undo).toBe(0);

  // Rechtsklick beendet den Baumodus
  await page.mouse.click(900, 500, { button: 'right' });
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.__oasenwerk.ui.buildType)).toBeNull();

  // Brunnen anklicken → Infopanel
  const well = await page.evaluate(() => {
    const a = window.__oasenwerk;
    const b = a.state.buildings.find((x) => x.type === 'brunnen');
    const w = a.renderer.tileToWorld(b.x, b.y);
    return a.renderer.worldToClient(w.x, w.y);
  });
  await page.mouse.click(well.x, well.y);
  await expect(page.locator('#info-panel')).toBeVisible();
  await expect(page.locator('#info-panel')).toContainText('Brunnen');
  await expect(page.locator('#info-panel')).toContainText('Wirkung');
  await expect(page.locator('#info-panel .bp-status, #info-panel .status-pill').first()).toBeVisible();

  // Abriss mit Bestätigung
  await page.click('#info-panel [data-action="demolish"]');
  await expect(page.locator('#info-panel [data-action="demolish-confirm"]')).toBeVisible();
  await page.click('#info-panel [data-action="demolish-confirm"]');
  await page.waitForTimeout(150);
  const afterDemolish = await page.evaluate(() => {
    const s = window.__oasenwerk.state;
    return { wells: s.buildings.filter((b) => b.type === 'brunnen').length, infoHidden: document.getElementById('info-panel').classList.contains('hidden'), demolished: s.stats.demolished };
  });
  expect(afterDemolish.wells).toBe(0);
  expect(afterDemolish.infoHidden).toBe(true);
  expect(afterDemolish.demolished).toBe(1);
  expect(errors).toEqual([]);
});

test('Tastatur, Kamera, Tutorial und alle Anzeige-Modals', async ({ page }) => {
  const errors = collectErrors(page);
  await startGame(page);

  // Geschwindigkeit
  await page.keyboard.press('2');
  expect(await page.evaluate(() => window.__oasenwerk.speed)).toBe(2);
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => window.__oasenwerk.speed)).toBe(0);
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => window.__oasenwerk.speed)).toBe(2);
  await page.keyboard.press('1');
  expect(await page.evaluate(() => window.__oasenwerk.speed)).toBe(1);

  // Kamera ziehen (Tutorial-Schritt „Schau dich um“)
  const camBefore = await page.evaluate(() => ({ ...window.__oasenwerk.renderer.camera }));
  await page.mouse.move(950, 520);
  await page.mouse.down();
  await page.mouse.move(820, 470, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(120);
  const camAfter = await page.evaluate(() => ({ ...window.__oasenwerk.renderer.camera, moved: window.__oasenwerk.state.stats.cameraMoved }));
  expect(camAfter.moved).toBe(true);
  expect(Math.abs(camAfter.x - camBefore.x) + Math.abs(camAfter.y - camBefore.y)).toBeGreaterThan(20);

  // Mausrad-Zoom
  const z0 = camAfter.zoom;
  await page.mouse.move(900, 500);
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(120);
  const z1 = await page.evaluate(() => window.__oasenwerk.renderer.camera.zoom);
  expect(z1).toBeGreaterThan(z0);

  // Pos1 findet die Oase wieder
  await page.keyboard.press('Home');
  await page.waitForTimeout(100);

  // Auftragsbuch
  await page.keyboard.press('g');
  await expect(page.locator('#modal-card')).toContainText('Auftragsbuch');
  await expect(page.locator('#modal-card')).toContainText('Zwei Beete für den Anfang');
  await page.click('#modal-card [data-tab="dorf"]');
  await expect(page.locator('#modal-card')).toContainText('Dorf & Steuern');
  await expect(page.locator('#modal-card #tax-range')).toBeVisible();
  expect(await page.evaluate(() => window.__oasenwerk.modalHold)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal-root')).toBeHidden();
  expect(await page.evaluate(() => window.__oasenwerk.modalHold)).toBe(false);

  // Wasser
  await page.click('#dock [data-dock="water"]');
  await expect(page.locator('#modal-card')).toContainText('Wasserlager der Oase');
  await page.keyboard.press('Escape');

  // Wetter
  await page.click('#weather-chip');
  await expect(page.locator('#modal-card')).toContainText('Wetter & Jahreszeit');
  await expect(page.locator('#modal-card')).toContainText('Jahreszeiten');
  await page.keyboard.press('Escape');

  // Erfolge
  await page.keyboard.press('e');
  await expect(page.locator('#modal-card')).toContainText('Erfolge & Meilensteine');
  await expect(page.locator('#modal-card .ach-card').first()).toBeVisible();
  await page.keyboard.press('Escape');

  // Menü + Hilfe
  await page.keyboard.press('m');
  await expect(page.locator('#modal-card')).toContainText('Weiterspielen');
  await page.click('#modal-card [data-action="open-modal"][data-modal="help"]');
  await expect(page.locator('#modal-card')).toContainText('Steuerung & Tipps');
  await expect(page.locator('#modal-card kbd').first()).toBeVisible();
  await page.keyboard.press('Escape');

  // Tutorial: „Alles klar“ (Schritt 1 ist nach Kamerabewegung bereits erledigt)
  const tutHidden = await page.locator('#tutorial-card').evaluate((el) => el.classList.contains('hidden'));
  if (!tutHidden) {
    const done = page.locator('#tutorial-card [data-tut-action][data-kind="done"]');
    if (await done.count()) await done.click();
    await page.waitForTimeout(100);
  }

  // Menü → Neues Spiel → Bestätigung → Startbildschirm mit neuem Kartenvorschlag
  await page.keyboard.press('m');
  await page.click('#modal-card [data-action="confirm-new"]');
  await expect(page.locator('#modal-card')).toContainText('Neue Oase beginnen?');
  await page.click('#modal-card [data-action="confirm-accept"]');
  await expect(page.locator('#start-screen')).toBeVisible();
  await expect(page.locator('#new-game-panel')).toBeVisible();
  const savedBeforeLeave = await page.evaluate(() => !!localStorage.getItem('oasenwerk:v1:slot:auto'));
  expect(savedBeforeLeave).toBe(true);
  expect(errors).toEqual([]);
});

test('Forschung, Karawanenhandel mit Auto-Pause, Speichern und Export/Import', async ({ page }) => {
  const errors = collectErrors(page);
  await startGame(page, 777);
  await page.keyboard.press('Space'); // pausieren für exakte Ressourcenwerte

  // Forschung: genug Mittel geben, dann echte Technologie per Klick erforschen
  await page.evaluate(() => { const s = window.__oasenwerk.state; s.res.knowledge = 30; s.res.coins = 300; });
  await page.keyboard.press('t');
  await expect(page.locator('#modal-card')).toContainText('Forschung');
  await page.click('#modal-card [data-action="research"][data-tech="bewaesserung"]');
  await page.waitForTimeout(150);
  const tech = await page.evaluate(() => {
    const s = window.__oasenwerk.state;
    return { techs: [...s.techs], knowledge: s.res.knowledge, coins: s.res.coins };
  });
  expect(tech.techs).toContain('bewaesserung');
  expect(tech.knowledge).toBe(26);
  expect(tech.coins).toBe(288);
  await page.keyboard.press('Escape');

  // Karawane losschicken und im Handel-Fenster auf Ankunft warten
  await page.evaluate(() => { const s = window.__oasenwerk.state; s.economy.nextCaravanAt = s.time.total + 1; });
  await page.keyboard.press('3');
  await page.keyboard.press('h');
  await expect(page.locator('#modal-card')).toContainText('Handel');
  await page.waitForFunction(() => window.__oasenwerk.state.caravan?.phase === 'trading', null, { timeout: 40000 });
  await page.waitForTimeout(400);

  const paused = await page.evaluate(() => ({
    hold: window.__oasenwerk.modalHold,
    speed: window.__oasenwerk.speed,
    t0: window.__oasenwerk.state.time.total,
  }));
  expect(paused.hold).toBe(true);
  expect(paused.speed).toBe(3);
  await expect(page.locator('#modal-card .trade-banner')).toContainText('Bleibt noch ca.');
  expect(await page.locator('#modal-card .trade-row').count()).toBeGreaterThanOrEqual(3);
  await page.waitForTimeout(600);
  const t1 = await page.evaluate(() => window.__oasenwerk.state.time.total);
  expect(t1).toBe(paused.t0); // Spiel steht still, solange das Handelsfenster offen ist

  // Ersten Kauf ausführen (Holz)
  const tradeBefore = await page.evaluate(() => {
    const s = window.__oasenwerk.state;
    return { wood: s.res.wood, coins: s.res.coins, trades: s.stats.trades };
  });
  await page.locator('#modal-card .trade-section').first().locator('.tr-exec').first().click();
  await page.waitForTimeout(200);
  const tradeAfter = await page.evaluate(() => {
    const s = window.__oasenwerk.state;
    return { wood: s.res.wood, coins: s.res.coins, trades: s.stats.trades, hold: window.__oasenwerk.modalHold };
  });
  expect(tradeAfter.wood).toBeGreaterThan(tradeBefore.wood);
  expect(tradeAfter.coins).toBeLessThan(tradeBefore.coins);
  expect(tradeAfter.trades).toBe(1);
  expect(tradeAfter.hold).toBe(true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('1');

  // Menü → Speichern in Platz 1
  await page.keyboard.press('m');
  await expect(page.locator('#modal-card')).toContainText('Menü');
  await page.click('#modal-card [data-action="open-modal"][data-modal="saves"][data-mode="save"]');
  await expect(page.locator('#modal-card')).toContainText('Oase sichern');
  await page.click('#modal-card [data-action="save-slot"][data-slot="1"]');
  await page.waitForTimeout(200);
  const saved = await page.evaluate(() => {
    const raw = localStorage.getItem('oasenwerk:v1:slot:1');
    if (!raw) return null;
    const p = JSON.parse(raw);
    return { seed: p.meta.seed, pop: p.meta.population, app: p.app };
  });
  expect(saved).not.toBeNull();
  expect(saved.seed).toBe(777);
  expect(saved.app).toBe('oasenwerk');

  // Export als JSON-Download
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#modal-card [data-action="export-save"]'),
  ]);
  const exportPath = await download.path();
  expect(download.suggestedFilename()).toMatch(/^oasenwerk-samen777-tag\d+\.json$/);
  expect(exportPath).toBeTruthy();

  // Zur Startseite → Weiterspielen laden
  await page.click('#modal-card [data-action="close-modal"]');
  await page.keyboard.press('m');
  await page.click('#modal-card [data-action="go-start"]');
  await expect(page.locator('#start-screen')).toBeVisible();
  await expect(page.locator('#btn-continue')).toBeVisible();
  await page.click('#btn-continue');
  await expect(page.locator('#game-root')).toBeVisible();
  await page.waitForFunction(() => window.__oasenwerk?.screen === 'game');
  const loaded = await page.evaluate(() => {
    const s = window.__oasenwerk.state;
    return { seed: s.seed, techs: [...s.techs], trades: s.stats.trades };
  });
  expect(loaded.seed).toBe(777);
  expect(loaded.techs).toContain('bewaesserung');
  expect(loaded.trades).toBe(1);

  // Import der exportierten Datei über den Datei-Dialog
  await page.setInputFiles('#import-file', exportPath);
  await page.waitForFunction(() => window.__oasenwerk?.state?.seed === 777);
  await expect(page.locator('.toast').filter({ hasText: 'Spielstand importiert' })).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('Handy (Touch)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('Start, Drawer-Baumenü, Bauen per Tippen und Infopanel', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page.locator('#start-screen')).toBeVisible();
    await page.tap('#btn-new');
    await expect(page.locator('#new-game-panel')).toBeVisible();
    await page.fill('#seed-input', '5151');
    await page.waitForTimeout(450);
    await page.tap('#btn-found');
    await expect(page.locator('#game-root')).toBeVisible();
    await page.waitForFunction(() => window.__oasenwerk?.screen === 'game');

    const layout = await page.evaluate(() => {
      const a = window.__oasenwerk;
      const dock = document.getElementById('dock').getBoundingClientRect();
      const panel = document.getElementById('build-panel');
      const noHScroll = document.documentElement.scrollWidth <= window.innerWidth + 1;
      return { buildOpen: a.ui.buildOpen, drawer: a.ui.isDrawer(), panelHidden: getComputedStyle(panel).transform !== 'none' && !a.ui.buildOpen, dockRight: dock.right, dockLeft: dock.left, vw: window.innerWidth, noHScroll };
    });
    expect(layout.drawer).toBe(true);
    expect(layout.buildOpen).toBe(false);
    expect(layout.dockLeft).toBeGreaterThanOrEqual(0);
    expect(layout.dockRight).toBeLessThanOrEqual(layout.vw);
    expect(layout.noHScroll).toBe(true);

    // Drawer öffnen, Kategorie und Gemüsebeet wählen
    await page.tap('#dock [data-dock="build"]');
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => window.__oasenwerk.ui.buildOpen)).toBe(true);
    await page.tap('#build-cats [data-cat="anbau"]');
    await page.tap('#build-list .build-card[data-build="gemuese"]');
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => window.__oasenwerk.ui.buildType)).toBe('gemuese');

    const target = await findBuildTile(page, 'gemuese');
    expect(target).not.toBeNull();
    const before = await page.evaluate(() => window.__oasenwerk.state.buildings.length);
    await page.touchscreen.tap(target.x, target.y);
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => {
      const a = window.__oasenwerk;
      return { n: a.state.buildings.length, type: a.state.buildings[a.state.buildings.length - 1].type, buildType: a.ui.buildType, hint: !document.getElementById('build-hint').classList.contains('hidden') };
    });
    expect(after.n).toBe(before + 1);
    expect(after.type).toBe('gemuese');
    expect(after.buildType).toBeNull();
    expect(after.hint).toBe(false);

    // Leeres Feld antippen schließt Panels; Gebäude antippen öffnet Infopanel
    const home = await page.evaluate(() => {
      const a = window.__oasenwerk;
      const b = a.state.buildings.find((x) => x.type === 'lehmhaus');
      const w = a.renderer.tileToWorld(b.x, b.y);
      return a.renderer.worldToClient(w.x, w.y);
    });
    await page.touchscreen.tap(home.x, home.y);
    await page.waitForTimeout(250);
    await expect(page.locator('#info-panel')).toBeVisible();
    await expect(page.locator('#info-panel')).toContainText('Lehmhaus');
    await expect(page.locator('#info-panel .panel-foot, #info-panel .ip-actions').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});
