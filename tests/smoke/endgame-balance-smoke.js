"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const GAME_HTML_PATH = path.resolve(__dirname, "..", "..", "游戏.html");

function loadGameHtml() {
  return fs.readFileSync(GAME_HTML_PATH, "utf8");
}

function loadGameScript() {
  const html = loadGameHtml();
  const match = html.match(/<script>\s*([\s\S]*?)\s*<\/script>\s*<\/body>/);
  assert(match, "未找到 游戏.html 内联脚本");
  return match[1].replace(/\binit\(\);\s*$/, "");
}

function createContext() {
  const elements = new Map();
  const appendedElements = [];
  function createElement(tagName = "div") {
    const attributes = {};
    return {
      tagName: String(tagName).toUpperCase(),
      className: "",
      textContent: "",
      innerHTML: "",
      style: {},
      attributes,
      setAttribute(name, value) {
        attributes[name] = String(value);
      },
      getAttribute(name) {
        return attributes[name];
      },
      remove() {},
      appendChild() {},
      classList: {
        add() {},
        remove() {},
        toggle() { return false; }
      }
    };
  }
  function getElement(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        id,
        innerHTML: "",
        textContent: "",
        className: "",
        disabled: false,
        style: {},
        classList: {
          add() {},
          remove() {},
          toggle() { return false; }
        }
      });
    }
    return elements.get(id);
  }

  return vm.createContext({
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    parseInt,
    parseFloat,
    isNaN,
    Infinity,
    NaN,
    structuredClone,
    __appendedElements: appendedElements,
    localStorage: {
      getItem() { return null; },
      setItem() {},
      removeItem() {}
    },
    confirm() { return true; },
    alert() {},
    setTimeout() { return 0; },
    clearTimeout() {},
    setInterval() { return 0; },
    clearInterval() {},
    requestAnimationFrame(callback) {
      if (typeof callback === "function") callback();
      return 0;
    },
    performance: { now: () => 0 },
    window: {
      addEventListener() {},
      removeEventListener() {}
    },
    document: {
      getElementById(id) {
        return getElement(id);
      },
      createElement(tagName) {
        return createElement(tagName);
      },
      body: {
        appendChild(element) {
          appendedElements.push(element);
        }
      },
      querySelector() {
        return null;
      },
      querySelectorAll() {
        return [];
      }
    }
  });
}

function evaluate(context, expression) {
  return vm.runInContext(expression, context, { timeout: 1000 });
}

function findHtmlTagById(html, id) {
  const match = html.match(new RegExp(`<[^>]*\\bid="${id}"[^>]*>`));
  assert(match, `missing #${id} element in game html`);
  return match[0];
}

function assertHtmlElementHasLiveRegion(html, id) {
  const tag = findHtmlTagById(html, id);
  assert.match(tag, /\srole="status"/, `#${id} should expose status semantics`);
  assert.match(tag, /\saria-live="polite"/, `#${id} should announce dynamic updates politely`);
}

const context = createContext();
const htmlSource = loadGameHtml();
["lastCatch", "comboDisplay", "offlineGold", "offlineFishList"].forEach(id => assertHtmlElementHasLiveRegion(htmlSource, id));
const scriptSource = loadGameScript();
new vm.Script(scriptSource, { filename: "游戏.html" }).runInContext(context);

assert.doesNotThrow(() => new vm.Script(scriptSource, { filename: "游戏.html" }), "脚本需要可被 vm.Script 编译");
assert.match(evaluate(context, "formatSpeedSeconds(0.02)"), /s\/条$/, "速度在 0.01s 以上时应继续显示 s/条");
assert.equal(evaluate(context, "formatSpeedSeconds(0.005).includes('鱼/秒')"), true, "速度低于 0.01s 时应显示鱼/秒");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    ownedRods: [0, 1],
    currentRodIndex: 1
  });
  renderAll();
`);
assert.match(evaluate(context, "document.getElementById('catchSpeed').textContent"), /s\/条$/, "主界面速度在 0.01s 以上时应显示 s/条");
assert.match(evaluate(context, "document.getElementById('upgradeList').innerHTML"), /s\/条/, "鱼竿列表在 0.01s 以上时应显示 s/条");

evaluate(context, `
  getEndlessRodSpeed = () => 0.005;
  state = migrateState({
    ...DEFAULT_STATE,
    ownedRods: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    currentRodIndex: 8
  });
  renderAll();
`);
assert.equal(evaluate(context, "effectiveSpeedSeconds(getCurrentRod()) < 0.01"), true, "测试前提失败：当前鱼竿速度需要低于 0.01s");
assert.equal(evaluate(context, "document.getElementById('catchSpeed').textContent.includes('鱼/秒')"), true, "主界面速度低于 0.01s 时应显示鱼/秒");
assert.equal(evaluate(context, "document.getElementById('upgradeList').innerHTML.includes('鱼/秒')"), true, "鱼竿列表在极快鱼竿时应显示鱼/秒");

const firstEndless = evaluate(context, "getEndlessRod(ENDLESS_ROD_START)");
const thirdEndless = evaluate(context, "getEndlessRod(ENDLESS_ROD_START + 2)");
const fifthEndless = evaluate(context, "getEndlessRod(ENDLESS_ROD_START + 4)");
const eternalRod = evaluate(context, "getUpgrade(ENDLESS_ROD_START - 1)");

assert.ok(firstEndless.speed <= 0.34, `首根无尽鱼竿应明显提速到 0.34s 或以下，当前为 ${firstEndless.speed}s`);
assert.ok(thirdEndless.speed <= 0.27, `前三阶无尽鱼竿应继续明显提速，第三阶当前为 ${thirdEndless.speed}s`);
assert.ok(fifthEndless.speed <= 0.25, `第五阶无尽鱼竿应接近速度下限，当前为 ${fifthEndless.speed}s`);
assert.ok(firstEndless.rareBonus - eternalRod.rareBonus >= 0.4, `首阶无尽鱼竿的稀有提升应显著高于永恒竿，当前差值为 ${(firstEndless.rareBonus - eternalRod.rareBonus).toFixed(2)}`);
assert.ok(thirdEndless.rareBonus - firstEndless.rareBonus >= 0.7, `前三阶无尽鱼竿应持续显著提高稀有权重，当前差值为 ${(thirdEndless.rareBonus - firstEndless.rareBonus).toFixed(2)}`);
evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    prestigeLevel: 20,
    achievements: { first_catch: true, catch_100: true, catch_1000: true, catch_10000: true, catch_100000: true, combo_50: true, prestige_10: true },
    ownedRods: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    currentRodIndex: 11,
    autoFishing: true
  });
`);
assert.ok(evaluate(context, "effectiveSpeedSeconds(getCurrentRod())") < 0.18, "移除硬下限后，理论速度应允许低于 0.18s");
assert.ok(evaluate(context, "effectiveSpeedSeconds(getCurrentRod())") > 0, "速度结算即使在极高加速下也必须保持正值");
assert.equal(evaluate(context, "typeof getAutoCatchBatchCount"), "function", "需要提供自动钓鱼 tick 批量补偿 helper");
assert.equal(evaluate(context, "getAutoCatchBatchCount(80, 0.02)"), 4, "80ms tick 下 0.02s/条应补偿 4 次自动捕鱼");
assert.equal(evaluate(context, "getAutoCatchBatchCount(1000, 0.001)"), evaluate(context, "AUTO_CATCH_MAX_BATCH"), "自动捕鱼单 tick 批量应有上限，避免极端速度无限循环");
const autoCatchBatchResult = evaluate(context, `
(() => {
  const originalSetTimeout = setTimeout;
  const originalClearTimeout = clearTimeout;
  const originalDateNow = Date.now;
  const originalSpeed = effectiveSpeedSeconds;
  const originalRandom = Math.random;
  const queue = [];
  let now = 0;
  try {
    setTimeout = (callback) => {
      queue.push(callback);
      return queue.length;
    };
    clearTimeout = () => {};
    Date.now = () => now;
    effectiveSpeedSeconds = () => 0.02;
    Math.random = () => 0.5;
    state = migrateState({
      ...DEFAULT_STATE,
      ownedRods: [0, 1],
      currentRodIndex: 1,
      autoFishing: true
    });
    comboCount = 0;
    catchCooldown = false;
    catchTimeoutId = null;
    const before = state.totalCatches;
    startCooldown();
    now = 80;
    queue.shift()();
    return state.totalCatches - before;
  } finally {
    setTimeout = originalSetTimeout;
    clearTimeout = originalClearTimeout;
    Date.now = originalDateNow;
    effectiveSpeedSeconds = originalSpeed;
    Math.random = originalRandom;
  }
})()
`);
assert.ok(autoCatchBatchResult >= 4, `80ms 自动钓鱼 tick 应至少补偿 4 次 catch，实际为 ${autoCatchBatchResult}`);

assert.equal(evaluate(context, "typeof getRodSkillEffects"), "function", "需要提供统一的鱼竿技能派生 helper");
assert.equal(evaluate(context, "typeof getFishDiscoveryProgress"), "function", "需要提供鱼类发现进度 helper");
assert.equal(evaluate(context, "typeof getDiscoveryBiasMultiplier"), "function", "需要提供未发现鱼权重偏置 helper");

const discoveryProgress = evaluate(context, `
(() => {
  state = migrateState({
    ...DEFAULT_STATE,
    ownedRods: [0],
    currentRodIndex: 0,
    fishCaught: { shrimp: true }
  });
  const progress = getFishDiscoveryProgress();
  return {
    totalDiscovered: progress.totalDiscovered,
    totalFish: progress.totalFish,
    unlockedDiscovered: progress.unlockedDiscovered,
    unlockedTotal: progress.unlockedTotal,
    unseenIds: progress.unlockedUnseenFish.map(fish => fish.id)
  };
})()
`);
assert.equal(discoveryProgress.totalDiscovered, 1, "发现进度应从 fishCaught 派生总发现数");
assert.equal(discoveryProgress.totalFish, evaluate(context, "FISH_TYPES.length"), "发现进度应报告鱼类总数");
assert.equal(discoveryProgress.unlockedDiscovered, 1, "当前鱼竿可达发现数应只统计已捕获可达鱼");
assert.equal(discoveryProgress.unlockedTotal, 4, "竹竿当前可达鱼池应包含普通和罕见鱼");
assert.deepEqual([...discoveryProgress.unseenIds], ["carp", "grass", "koi"], "发现进度应列出当前可达但未发现的鱼");

const discoveryBias = evaluate(context, `
(() => {
  state = migrateState({
    ...DEFAULT_STATE,
    ownedRods: [0],
    currentRodIndex: 0,
    fishCaught: { shrimp: true }
  });
  return {
    caught: getDiscoveryBiasMultiplier(FISH_TYPES.find(fish => fish.id === "shrimp")),
    unseen: getDiscoveryBiasMultiplier(FISH_TYPES.find(fish => fish.id === "carp")),
    locked: getDiscoveryBiasMultiplier(FISH_TYPES.find(fish => fish.id === "bass"))
  };
})()
`);
assert.equal(discoveryBias.caught, 1, "已发现鱼不应获得发现偏置");
assert.ok(discoveryBias.unseen > 1, "当前可达未发现鱼应获得基础发现偏置");
assert.equal(discoveryBias.locked, 1, "当前鱼竿锁定的鱼不应因未发现获得偏置");

const weightedDiscovery = evaluate(context, `
(() => {
  const rod = getUpgrade(0);
  state = migrateState({
    ...DEFAULT_STATE,
    ownedRods: [0],
    currentRodIndex: 0,
    fishCaught: { shrimp: true, grass: true, koi: true },
    achievements: {}
  });
  const unseenWeight = getWeightedFish(rod).find(item => item.fish.id === "carp").weight;
  const includesLocked = getWeightedFish(rod).some(item => item.fish.id === "bass");
  state.fishCaught.carp = true;
  const seenWeight = getWeightedFish(rod).find(item => item.fish.id === "carp").weight;
  state.fishCaught.carp = false;
  state.achievements.all_fish = true;
  const stackedWeight = getWeightedFish(rod).find(item => item.fish.id === "carp").weight;
  return { unseenWeight, seenWeight, stackedWeight, includesLocked };
})()
`);
assert.ok(weightedDiscovery.unseenWeight > weightedDiscovery.seenWeight, "getWeightedFish 应提高可达未发现鱼权重");
assert.equal(weightedDiscovery.includesLocked, false, "getWeightedFish 不应把当前鱼竿未解锁鱼加入候选");
assert.ok(weightedDiscovery.stackedWeight > weightedDiscovery.unseenWeight, "图鉴成就 unseenFishBias 应与基础发现偏置叠加");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    ownedRods: [0],
    currentRodIndex: 0,
    fishCaught: { shrimp: true },
    inventory: {}
  });
  renderInventory();
`);
const discoveryInventoryHtml = evaluate(context, "document.getElementById('inventory').innerHTML");
assert.match(discoveryInventoryHtml, /鱼类图鉴[\s\S]*1\/16/, "库存区应渲染总鱼类发现进度");
assert.match(discoveryInventoryHtml, /当前可达[\s\S]*1\/4/, "库存区应渲染当前鱼竿可达发现进度");
assert.match(discoveryInventoryHtml, /可达未发现[\s\S]*鲫鱼/, "库存区应列出当前可达但未发现的鱼");
assert.match(discoveryInventoryHtml, /class="discovery-summary" role="status" aria-live="polite"/, "发现进度摘要应具备礼貌 live-region 语义");
assert.match(discoveryInventoryHtml, /暂无鱼获/, "无库存时仍应保留原有空状态");

const prestige40Bonuses = evaluate(context, `
  getPrestigeBonuses({
    ...DEFAULT_STATE,
    prestigeLevel: 40
  })
`);
assert.ok(prestige40Bonuses.speed > 2, `40 prestige speed bonus should beat the old 200% linear baseline, got ${(prestige40Bonuses.speed * 100).toFixed(1)}%`);
assert.ok(prestige40Bonuses.rare > 1.2, `40 prestige rare bonus should beat the old 120% linear baseline, got ${(prestige40Bonuses.rare * 100).toFixed(1)}%`);
assert.ok(prestige40Bonuses.sell > 2, `40 prestige sell bonus should beat the old 200% linear baseline, got ${(prestige40Bonuses.sell * 100).toFixed(1)}%`);
assert.ok(prestige40Bonuses.speed - 40 * 0.05 >= 0.4, `40 prestige speed bonus should exceed the old linear curve by at least 40%, got ${((prestige40Bonuses.speed - 40 * 0.05) * 100).toFixed(1)}%`);
assert.ok(prestige40Bonuses.rare - 40 * 0.03 >= 0.25, `40 prestige rare bonus should exceed the old linear curve by at least 25%, got ${((prestige40Bonuses.rare - 40 * 0.03) * 100).toFixed(1)}%`);
assert.ok(prestige40Bonuses.sell - 40 * 0.05 >= 0.45, `40 prestige sell bonus should exceed the old linear curve by at least 45%, got ${((prestige40Bonuses.sell - 40 * 0.05) * 100).toFixed(1)}%`);

const fixedRodSkills = evaluate(context, "UPGRADES.map(rod => rod.skill)");
assert.equal(fixedRodSkills.length, 8, `固定鱼竿应保留 8 个技能配置，当前为 ${fixedRodSkills.length}`);
assert.equal(new Set(fixedRodSkills.map(skill => skill.id)).size, fixedRodSkills.length, "每根固定鱼竿都应拥有独特技能");
fixedRodSkills.forEach((skill, index) => {
  assert.ok(skill?.name && skill.name.length >= 2, `固定鱼竿 ${index} 的技能需要具备名称`);
  assert.ok(skill?.desc && skill.desc.length >= 6, `固定鱼竿 ${index} 的技能需要具备说明`);
});

const endlessSkill = evaluate(context, "getEndlessRod(ENDLESS_ROD_START).skill");
assert.equal(endlessSkill.id, "endless_resonance", "无尽鱼竿应挂接统一技能规则");
assert.match(endlessSkill.desc, /稀有|售价|远征/, "无尽鱼竿技能说明应体现统一继承收益");
assert.ok(evaluate(context, "getRodSkillEffects(getEndlessRod(ENDLESS_ROD_START)).rare") > 0, "无尽鱼竿技能应真实提升稀有收益");
assert.ok(evaluate(context, "getRodSkillEffects(getEndlessRod(ENDLESS_ROD_START)).sell") > 0, "无尽鱼竿技能应真实影响资源循环");

const carbonSpeed = evaluate(context, "effectiveSpeedSeconds(getUpgrade(1))");
const carbonBaseSpeed = evaluate(context, "getUpgrade(1).speed");
assert.ok(carbonSpeed < carbonBaseSpeed, "碳素竿技能应真实降低自动钓鱼周期");

const migratedAutoCombo = evaluate(context, "migrateState({ prestigeLevel: 20, ownedRods: [0, 1], currentRodIndex: 1 })");
assert.equal(migratedAutoCombo.autoComboUnlocked, true, "旧存档首次达到转生 Lv.20 后应自动解锁自动连击");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    prestigeLevel: 19,
    autoComboUnlocked: false,
    ownedRods: [0, 1],
    currentRodIndex: 1,
    autoFishing: true
  });
  comboCount = 0;
  updateComboUI();
`);
assert.equal(evaluate(context, "document.getElementById('comboDisplay').textContent"), "自动钓鱼中，连击暂停", "20 转生前自动钓鱼应继续与连击互斥");
evaluate(context, "performAutoCatch()");
assert.equal(evaluate(context, "comboCount"), 0, "20 转生前自动钓鱼不应累积连击");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    prestigeLevel: 20,
    ownedRods: [0, 1],
    currentRodIndex: 1,
    autoFishing: true
  });
  comboCount = 0;
  updateComboUI();
`);
assert.equal(evaluate(context, "state.autoComboUnlocked"), true, "达到 20 转生后需要持久化自动连击解锁");
assert.ok(/待启动|连击/.test(evaluate(context, "document.getElementById('comboDisplay').textContent")), "解锁后 UI 应展示自动连击状态而不是暂停提示");
evaluate(context, "performAutoCatch()");
assert.equal(evaluate(context, "comboCount"), 1, "达到 20 转生后自动钓鱼应开始累积连击");
assert.ok(evaluate(context, "comboRareBonus()") > 0, "达到 20 转生后自动连击应提供真实稀有收益");
assert.match(evaluate(context, "document.getElementById('comboDisplay').textContent"), /1 连击/, "自动连击解锁后 UI 应显示连击进度");

assert.equal(evaluate(context, "typeof getAchievementRewardEffects"), "function", "需要提供统一的成就奖励 helper");
assert.equal(evaluate(context, "typeof getRodCostDiscountBuckets"), "function", "需要提供鱼竿价格折扣乘区 helper");
assert.equal(evaluate(context, "typeof getRodCostMultiplier"), "function", "需要提供鱼竿价格倍率 helper");
assert.equal(evaluate(context, "typeof getRodCost"), "function", "需要提供折后鱼竿价格 helper");

const cappedRodCostMultiplier = evaluate(context, `
  (() => {
    const achievement = ACHIEVEMENTS.find(item => item.id === "first_catch");
    const previous = achievement.effects.rodCostDiscount;
    achievement.effects.rodCostDiscount = 0.9;
    const multiplier = getRodCostMultiplier({
      ...DEFAULT_STATE,
      achievements: { first_catch: true }
    });
    if (previous === undefined) {
      delete achievement.effects.rodCostDiscount;
    } else {
      achievement.effects.rodCostDiscount = previous;
    }
    return multiplier;
  })()
`);
assert.ok(Math.abs(cappedRodCostMultiplier - 0.6) < 0.000001, `单个鱼竿价格折扣乘区应封顶到 0.6 倍，当前为 ${cappedRodCostMultiplier}`);

const multiBucketRodCostMultiplier = evaluate(context, `
  (() => {
    const original = getRodCostDiscountBuckets;
    try {
      getRodCostDiscountBuckets = () => ({ achievement: 0.9, event: 0.25 });
      return getRodCostMultiplier(DEFAULT_STATE);
    } finally {
      getRodCostDiscountBuckets = original;
    }
  })()
`);
assert.ok(Math.abs(multiBucketRodCostMultiplier - 0.45) < 0.000001, `鱼竿价格折扣应按乘区独立相乘，当前倍率为 ${multiBucketRodCostMultiplier}`);

const baseSeaRodCost = evaluate(context, "getRodCost(2, { ...DEFAULT_STATE, achievements: {} })");
const discountedSeaRodCost = evaluate(context, `
  getRodCost(2, {
    ...DEFAULT_STATE,
    achievements: { first_catch: true }
  })
`);
assert.ok(discountedSeaRodCost < baseSeaRodCost, `成就奖励应降低下一根鱼竿价格，基础 ${baseSeaRodCost}，折后 ${discountedSeaRodCost}`);
assert.equal(evaluate(context, "getUpgrade(2).cost"), baseSeaRodCost, "折扣不应改变鱼竿基础 cost 配置");

const legacyRodCostState = evaluate(context, `
  (() => {
    const legacy = migrateState({
      gold: getUpgrade(2).cost,
      ownedRods: [0, 1],
      currentRodIndex: 1
    });
    state = legacy;
    renderUpgrades();
    return {
      cost: getRodCost(2, legacy),
      planTarget: getActionPlan(legacy).actions[0].target,
      rodListHtml: document.getElementById("upgradeList").innerHTML
    };
  })()
`);
assert.equal(legacyRodCostState.cost, baseSeaRodCost, "旧存档缺少 achievements 字段时鱼竿价格 helper 不应崩溃");
assert.equal(legacyRodCostState.planTarget, baseSeaRodCost, "旧存档缺少 achievements 字段时作战路线仍应使用鱼竿价格 helper");
assert.match(legacyRodCostState.rodListHtml, new RegExp(`buyUpgrade\\(2\\)[\\s\\S]*>${baseSeaRodCost.toLocaleString("zh-CN")}<\\/button>`), "旧存档缺少 achievements 字段时鱼竿列表仍应渲染价格");
assert.doesNotMatch(legacyRodCostState.rodListHtml, /折后价|原价/, "无折扣时鱼竿列表不应显示折扣提示");

const loadedLegacyRodDiscount = evaluate(context, `
  (() => {
    const previousGetItem = localStorage.getItem;
    const previousSetItem = localStorage.setItem;
    try {
      localStorage.getItem = key => key === SAVE_KEY ? JSON.stringify({
        gold: 0,
        totalCatches: 1,
        lifetimeCatches: 1,
        ownedRods: [0, 1],
        currentRodIndex: 1,
        achievements: {}
      }) : null;
      localStorage.setItem = () => {};
      init();
      return {
        firstCatch: Boolean(state.achievements.first_catch),
        baseCost: getUpgrade(2).cost,
        cost: getRodCost(2),
        rodListHtml: document.getElementById("upgradeList").innerHTML
      };
    } finally {
      localStorage.getItem = previousGetItem;
      localStorage.setItem = previousSetItem;
    }
  })()
`);
assert.equal(loadedLegacyRodDiscount.firstCatch, true, "加载已有捕获数的旧存档后应补发第一竿成就");
assert.ok(loadedLegacyRodDiscount.cost < loadedLegacyRodDiscount.baseCost, "加载旧存档补发成就后鱼竿价格应下降");
assert.match(loadedLegacyRodDiscount.rodListHtml, /折后价/, "鱼竿列表应明确显示折后价");
assert.match(loadedLegacyRodDiscount.rodListHtml, /原价/, "鱼竿列表应明确显示原价对照");

const manualRodPurchase = evaluate(context, `
  (() => {
    state = migrateState({
      ...DEFAULT_STATE,
      gold: getRodCost(2, { ...DEFAULT_STATE, achievements: { first_catch: true, rod_carbon: true, prestige_1: true, prestige_10: true } }),
      achievements: { first_catch: true, rod_carbon: true, prestige_1: true, prestige_10: true },
      ownedRods: [0, 1],
      currentRodIndex: 1
    });
    const cost = getRodCost(2);
    const baseCost = getUpgrade(2).cost;
    buyUpgrade(2);
    return { bought: state.ownedRods.includes(2), remainingGold: state.gold, cost, baseCost };
  })()
`);
assert.ok(manualRodPurchase.cost < manualRodPurchase.baseCost, "测试前提失败：手动购买需要处于折后可买但原价不可买状态");
assert.equal(manualRodPurchase.bought, true, "手动购买应使用折后鱼竿价格判断余额");
assert.equal(manualRodPurchase.remainingGold, 0, "手动购买应按折后鱼竿价格扣款");

const automatedRodPurchase = evaluate(context, `
  (() => {
    state = migrateState({
      ...DEFAULT_STATE,
      gold: getRodCost(2, { ...DEFAULT_STATE, achievements: { first_catch: true, rod_carbon: true, prestige_1: true, prestige_10: true } }),
      achievements: { first_catch: true, rod_carbon: true, prestige_1: true, prestige_10: true },
      ownedRods: [0, 1],
      currentRodIndex: 1,
      prestigeLevel: 20,
      automation: { sell: false, rod: true, prestige: false }
    });
    const cost = getRodCost(2);
    const baseCost = getUpgrade(2).cost;
    runAutomation();
    return { bought: state.ownedRods.includes(2), remainingGold: state.gold, cost, baseCost };
  })()
`);
assert.ok(automatedRodPurchase.cost < automatedRodPurchase.baseCost, "测试前提失败：自动买竿需要处于折后可买但原价不可买状态");
assert.equal(automatedRodPurchase.bought, true, "自动买竿应使用折后鱼竿价格判断余额");
assert.equal(automatedRodPurchase.remainingGold, 0, "自动买竿应按折后鱼竿价格扣款");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    gold: getRodCost(2, { ...DEFAULT_STATE, achievements: { first_catch: true, rod_carbon: true } }),
    achievements: { first_catch: true, rod_carbon: true },
    ownedRods: [0, 1],
    currentRodIndex: 1
  });
  renderUpgrades();
`);
const rodListHtmlWithDiscount = evaluate(context, "document.getElementById('upgradeList').innerHTML");
assert.match(rodListHtmlWithDiscount, new RegExp(`buyUpgrade\\(2\\)[\\s\\S]*>${discountedSeaRodCost.toLocaleString("zh-CN")}<\\/button>`), "鱼竿列表购买按钮应显示折后价格");
assert.doesNotMatch(rodListHtmlWithDiscount, new RegExp(`buyUpgrade\\(2\\)[\\s\\S]*>${baseSeaRodCost.toLocaleString("zh-CN")}<\\/button>`), "鱼竿列表购买按钮不应继续显示原价");

const discountedActionPlan = evaluate(context, `
  getActionPlan(migrateState({
    ...DEFAULT_STATE,
    gold: getRodCost(2, { ...DEFAULT_STATE, achievements: { first_catch: true, rod_carbon: true } }),
    achievements: { first_catch: true, rod_carbon: true },
    ownedRods: [0, 1],
    currentRodIndex: 1
  })).actions[0]
`);
assert.equal(discountedActionPlan.target, discountedSeaRodCost, "作战路线下一根鱼竿目标应使用折后价格");
assert.equal(discountedActionPlan.status, "金币已够", "作战路线状态应按折后价格判断是否够钱");
assert.ok(discountedActionPlan.percent >= 100, "作战路线进度应按折后价格计算满进度");

const belowDiscountActionPlan = evaluate(context, `
  getActionPlan(migrateState({
    ...DEFAULT_STATE,
    gold: getRodCost(2, { ...DEFAULT_STATE, achievements: { first_catch: true, rod_carbon: true } }) - 1,
    achievements: { first_catch: true, rod_carbon: true },
    ownedRods: [0, 1],
    currentRodIndex: 1
  })).actions[0]
`);
assert.equal(belowDiscountActionPlan.status, "继续捕鱼", "作战路线应在低于折后价格时继续提示捕鱼");

const achievementBonus = evaluate(context, `
  getAchievementRewardEffects({
    ...DEFAULT_STATE,
    achievements: {
      first_catch: true,
      catch_100: true,
      catch_1000: true,
      gold_10000: true,
      cosmic_fish: true
    }
  })
`);
assert.ok(achievementBonus.startGold >= 25, "成就奖励应提供开局金币");
assert.equal(achievementBonus.autoFishAnyRod, true, "成就奖励应可解锁任意鱼竿自动钓鱼");
assert.ok(achievementBonus.achievementSpeed > 0, "成就速度奖励应存在独立字段");
assert.ok(achievementBonus.sell > 0, "成就奖励应提供售价加成");
assert.equal(evaluate(context, "typeof getAchievementSpeedMultiplier"), "function", "成就速度独立乘区应提供统一 helper");
assert.equal(evaluate(context, `
  getProgressionBonuses({
    ...DEFAULT_STATE,
    achievements: { first_catch: true, catch_1000: true, prestige_1: true, catch_100000: true }
  }).speed
`), 0, "成就速度奖励不应继续混入 progression speed 篮子");
assert.ok(evaluate(context, `
  getAchievementSpeedMultiplier({
    ...DEFAULT_STATE,
    achievements: { first_catch: true, catch_1000: true, prestige_1: true, catch_100000: true }
  })
`) > 1.4, "成就速度独立乘区应形成明显倍率体感");
assert.ok(achievementBonus.doubleCatchChance > 0, "混合型奖励应包含一杆多鱼奇效");
assert.ok(achievementBonus.sell > 0, "成就奖励应可提升售价");
assert.ok(achievementBonus.offlineCritChance > 0, "后期成就应包含离线暴击类奇效");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    achievements: {},
    currentRodIndex: 0
  });
`);
const baseBambooSpeed = evaluate(context, "effectiveSpeedSeconds(getUpgrade(0))");
evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    achievements: { first_catch: true, catch_1000: true, prestige_1: true, catch_100000: true },
    currentRodIndex: 0
  });
`);
const achievementScaledBambooSpeed = evaluate(context, "effectiveSpeedSeconds(getUpgrade(0))");
assert.ok(achievementScaledBambooSpeed < baseBambooSpeed, "成就速度奖励应以独立乘区降低最终秒数");

assert.equal(evaluate(context, "typeof getFleetBonuses"), "function", "船队成长应通过统一 helper 派生");
assert.equal(evaluate(context, "typeof getResearchBonuses"), "function", "研究成长应通过统一 helper 派生");
assert.equal(evaluate(context, "typeof getAscensionBonuses"), "function", "星图突破成长应通过统一 helper 派生");

const fleetGrowth = evaluate(context, `
  getProgressionBonuses({
    ...DEFAULT_STATE,
    fleetLevel: 10
  })
`);
assert.ok(fleetGrowth.speed >= 0.30, `船队 Lv.10 速度加成应至少 +30%，当前为 ${(fleetGrowth.speed * 100).toFixed(1)}%`);
assert.ok(fleetGrowth.sell >= 0.50, `船队 Lv.10 售价加成应至少 +50%，当前为 ${(fleetGrowth.sell * 100).toFixed(1)}%`);

const researchGrowth = evaluate(context, `
  getProgressionBonuses({
    ...DEFAULT_STATE,
    research: { sonar: 10, logistics: 10, market: 10 }
  })
`);
assert.ok(researchGrowth.rare >= 0.60, `声纳 Lv.10 稀有加成应至少 +60%，当前为 ${(researchGrowth.rare * 100).toFixed(1)}%`);
assert.ok(researchGrowth.speed >= 0.50, `后勤 Lv.10 速度加成应至少 +50%，当前为 ${(researchGrowth.speed * 100).toFixed(1)}%`);
assert.ok(researchGrowth.sell >= 0.80, `商会 Lv.10 售价加成应至少 +80%，当前为 ${(researchGrowth.sell * 100).toFixed(1)}%`);
assert.ok(researchGrowth.offlineHours >= 160, `后勤 Lv.10 离线加成应至少 +160 小时，当前为 ${researchGrowth.offlineHours} 小时`);

const ascensionGrowth = evaluate(context, `
  getProgressionBonuses({
    ...DEFAULT_STATE,
    ascensionLevel: 3
  })
`);
assert.ok(ascensionGrowth.speed >= 0.36, `星图 Lv.3 速度加成应至少 +36%，当前为 ${(ascensionGrowth.speed * 100).toFixed(1)}%`);
assert.ok(ascensionGrowth.rare >= 0.54, `星图 Lv.3 稀有加成应至少 +54%，当前为 ${(ascensionGrowth.rare * 100).toFixed(1)}%`);
assert.ok(ascensionGrowth.sell >= 0.75, `星图 Lv.3 售价加成应至少 +75%，当前为 ${(ascensionGrowth.sell * 100).toFixed(1)}%`);
assert.ok(ascensionGrowth.offlineHours >= 216, `星图 Lv.3 离线加成应至少 +216 小时，当前为 ${ascensionGrowth.offlineHours} 小时`);

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    prestigeLevel: 50,
    tideEssence: 999999,
    fleetLevel: 10,
    research: { sonar: 10, logistics: 10, market: 10 },
    ascensionLevel: 3
  });
  renderProgressionSystems();
`);
const progressionListHtml = evaluate(context, "document.getElementById('progressionList').innerHTML");
assert.match(progressionListHtml, /速度 \+30%/, "船队 UI 应显示新速度倍率");
assert.match(progressionListHtml, /售价 \+50%/, "船队 UI 应显示新售价倍率");
assert.match(progressionListHtml, /声纳研究[\s\S]*稀有 \+60%/, "声纳 UI 应显示新稀有倍率");
assert.match(progressionListHtml, /后勤研究[\s\S]*速度 \+50%[\s\S]*离线 \+160小时/, "后勤 UI 应显示新速度和离线倍率");
assert.match(progressionListHtml, /商会研究[\s\S]*售价 \+80%/, "商会 UI 应显示新售价倍率");
assert.match(progressionListHtml, /星图突破[\s\S]*速度 \+36%[\s\S]*稀有 \+54%[\s\S]*售价 \+75%[\s\S]*离线 \+216小时/, "星图 UI 应显示新永久倍率");

assert.equal(evaluate(context, "isAutoFishingUnlocked({ ...DEFAULT_STATE, currentRodIndex: 0, achievements: { catch_100: true } })"), true, "拿到自动钓鱼执照后，竹竿也应可自动钓鱼");
assert.equal(evaluate(context, "isAutoFishingUnlocked({ ...DEFAULT_STATE, currentRodIndex: 0, achievements: {} })"), false, "没有执照时竹竿不应自动钓鱼");

evaluate(context, `
  Math.random = () => 0;
  state = migrateState({
    ...DEFAULT_STATE,
    achievements: { catch_1000: true },
    ownedRods: [0],
    currentRodIndex: 0,
    inventory: {}
  });
  catchFish({ manual: true });
`);
assert.ok(evaluate(context, "Object.values(state.inventory).reduce((sum, value) => sum + Number(value || 0), 0)") >= 2, "一杆多鱼奖励应真实增加鱼获数量");

evaluate(context, `
  Math.random = () => 0;
  state = migrateState({
    ...DEFAULT_STATE,
    achievements: { catch_100: true, catch_1000: true, gold_10000: true, cosmic_fish: true },
    ownedRods: [0, 1, 2, 3, 4],
    currentRodIndex: 4
  });
  refreshMarket(true);
  state.lastSaveTime = Date.now() - 7200000;
`);
const offline = evaluate(context, "calcOfflineEarnings()");
assert.ok(offline && offline.gold > 0, "离线收益应继续可结算");
assert.equal(Boolean(offline.crit), true, "离线暴击奖励触发时应标记 crit");

assert.ok(evaluate(context, "getCompletedChallengeBonuses({ completedChallenges: { slow_tide: true } }).speed") >= 0.25, "潮汐挑战奖励应提升到约 5 倍强度");
assert.equal(evaluate(context, "CHALLENGES.length"), 5, "潮汐挑战应扩展到 5 个");
assert.equal(evaluate(context, "CHALLENGES.every(item => item.penalties && item.rewardEffects)"), true, "潮汐挑战惩罚和奖励应由配置驱动");
const existingChallengeBonuses = evaluate(context, "getCompletedChallengeBonuses({ completedChallenges: { slow_tide: true, thin_market: true, quiet_deep: true } })");
assert.equal(existingChallengeBonuses.speed, 0.25, "旧的慢潮试炼速度奖励不应回退");
assert.equal(existingChallengeBonuses.sell, 0.60, "旧的薄利鱼市售价奖励不应回退");
assert.equal(existingChallengeBonuses.rare, 0.30, "旧的静默深海稀有奖励不应回退");

const surgeChallengeEffects = evaluate(context, "getChallengeEffects({ ...DEFAULT_STATE, activeChallenge: 'surge_market' })");
assert.ok(surgeChallengeEffects.speedPenalty >= 0.35, "涌浪鱼市应施加速度惩罚");
assert.ok(surgeChallengeEffects.sellMultiplier <= 0.75, "涌浪鱼市应施加售价惩罚");
assert.equal(evaluate(context, "CHALLENGES.find(item => item.id === 'surge_market').complete({ ...DEFAULT_STATE, totalSold: 1000 })"), true, "涌浪鱼市应能通过本轮售鱼量完成");

const abyssChallengeEffects = evaluate(context, "getChallengeEffects({ ...DEFAULT_STATE, activeChallenge: 'abyss_current' })");
assert.ok(abyssChallengeEffects.speedPenalty >= 0.25, "深压暗流应施加速度惩罚");
assert.ok(abyssChallengeEffects.rarePenalty >= 0.25, "深压暗流应施加稀有惩罚");
assert.equal(evaluate(context, "CHALLENGES.find(item => item.id === 'abyss_current').complete({ ...DEFAULT_STATE, ownedRods: [0, 1, 2, 3, 4, 5, 6] })"), true, "深压暗流应能通过购买虚空竿完成");

const expandedChallengeBonuses = evaluate(context, "getCompletedChallengeBonuses({ completedChallenges: { slow_tide: true, thin_market: true, quiet_deep: true, surge_market: true, abyss_current: true } })");
assert.ok(expandedChallengeBonuses.speed >= 0.43, "新增潮汐挑战完成后应提供额外永久速度");
assert.ok(expandedChallengeBonuses.sell >= 0.78, "新增潮汐挑战完成后应提供额外永久售价");
assert.ok(Math.abs(expandedChallengeBonuses.rare - 0.45) < 0.000001, "新增潮汐挑战完成后应提供额外永久稀有");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    prestigeLevel: 10
  });
  renderChallengeSystems();
`);
assert.equal(evaluate(context, "document.getElementById('challengeProgress').textContent"), "0/5", "挑战进度 UI 应使用新的挑战总数");
assert.match(evaluate(context, "document.getElementById('challengeList').innerHTML"), /涌浪鱼市/, "挑战列表应渲染新增涌浪鱼市");
assert.match(evaluate(context, "document.getElementById('challengeList').innerHTML"), /深压暗流/, "挑战列表应渲染新增深压暗流");
assert.equal(evaluate(context, "migrateState({ activeChallenge: 'surge_market' }).activeChallenge"), "surge_market", "旧存档迁移应接受新增挑战 ID");
assert.ok(evaluate(context, "getStellarBonuses({ stellarLevel: 1, stellarUpgrades: { gravity: 1, nebula: 0, archive: 0 } }).speed") >= 0.40, "星核奖励应提升到约 5 倍强度");
assert.ok(evaluate(context, "calculateEssenceGain(2)") >= 10, "潮汐精华奖励应明显提高");
assert.ok(evaluate(context, "STAR_SEA_ROUTES[0].trailReward") >= 20, "航线基础航迹奖励应提升到约 5 倍");
assert.ok(evaluate(context, "calculateStardustGain.call({}) || calculateStardustGain()") >= 0, "星尘收益函数应可继续运行");
assert.ok(evaluate(context, "STAR_SEA_ROUTES[0].trailReward >= 40 || STAR_SEA_ROUTES[1].trailReward >= 30"), "航迹获取倍率应在上一轮基础上再被拉高");
const singleRouteFirstClearRewards = evaluate(context, "STAR_SEA_ROUTES.map(route => (route.trailReward + route.firstBonus) * 2)");
const maxSingleRouteFirstClearReward = Math.max(...singleRouteFirstClearRewards);
assert.ok(evaluate(context, "VOID_TRACE_UNLOCK") > maxSingleRouteFirstClearReward, "虚空航迹门槛应高于任一单条星海航线首通奖励，避免一首通立刻跳层");
singleRouteFirstClearRewards.forEach((reward, index) => {
  assert.equal(evaluate(context, `
    isVoidUnlocked(migrateState({
      ...DEFAULT_STATE,
      stellarLevel: 3,
      starSea: {
        traces: ${reward},
        activeRoute: null,
        completedRoutes: { [STAR_SEA_ROUTES[${index}].id]: true },
        routeRuns: { [STAR_SEA_ROUTES[${index}].id]: 1 },
        modules: { sail: 0, chart: 0, harbor: 0 }
      }
    }))
  `), false, `完成第 ${index + 1} 条星海航线后应仍停留在星海阶段`);
});
assert.equal(evaluate(context, `
  isVoidUnlocked(migrateState({
    ...DEFAULT_STATE,
    stellarLevel: 3,
    starSea: {
      traces: 0,
      activeRoute: null,
      completedRoutes: { [STAR_SEA_ROUTES[0].id]: true, [STAR_SEA_ROUTES[1].id]: true },
      routeRuns: { [STAR_SEA_ROUTES[0].id]: 1, [STAR_SEA_ROUTES[1].id]: 1 },
      modules: { sail: 0, chart: 0, harbor: 0 }
    }
  }))
`), true, "完成 2 条星海航线后应解锁虚空");
assert.equal(evaluate(context, `
  isVoidUnlocked(migrateState({
    ...DEFAULT_STATE,
    stellarLevel: 3,
    starSea: {
      traces: VOID_TRACE_UNLOCK,
      activeRoute: null,
      completedRoutes: {},
      routeRuns: {},
      modules: { sail: 0, chart: 0, harbor: 0 }
    }
  }))
`), true, "达到航迹门槛时仍应能通过航迹路径解锁虚空");
assert.equal(evaluate(context, `
(() => {
  let abyssLocked = true;
  const originalQuerySelector = document.querySelector;
  const stellarButton = { classList: { toggle() {} } };
  const abyssButton = {
    classList: {
      toggle(name, value) {
        if (name === "locked") abyssLocked = Boolean(value);
      }
    }
  };
  document.querySelector = selector => {
    if (selector === '.left-tab-btn[data-tab="stellar"]') return stellarButton;
    if (selector === '.left-tab-btn[data-tab="abyss"]') return abyssButton;
    return null;
  };
  try {
    state = migrateState({
      ...DEFAULT_STATE,
      stellarLevel: 3,
      starSea: {
        traces: 0,
        activeRoute: null,
        completedRoutes: { [STAR_SEA_ROUTES[0].id]: true, [STAR_SEA_ROUTES[1].id]: true },
        routeRuns: { [STAR_SEA_ROUTES[0].id]: 1, [STAR_SEA_ROUTES[1].id]: 1 },
        modules: { sail: 0, chart: 0, harbor: 0 }
      }
    });
    updateTabVisibility();
    return abyssLocked;
  } finally {
    document.querySelector = originalQuerySelector;
  }
})()
`), false, "完成 2 条星海航线后深渊/虚空标签入口应解除锁定");
assert.ok(evaluate(context, "CONSTELLATIONS.find(item => item.id === 'orion').effects.sellMultiplier") > 0, "星座航线应新增独立售价乘区路径");
assert.ok(evaluate(context, "STELLAR_RESONANCES.find(item => item.id === 'nebula').effects.sellMultiplier") > 0, "星核共振应新增独立售价乘区路径");
assert.ok(evaluate(context, "STAR_SEA_MODULES.find(item => item.id === 'sail').effects.sellMultiplier") > 0, "星海模块应新增独立售价乘区路径");
assert.ok(evaluate(context, "VOID_ADAPTATIONS.find(item => item.id === 'hull').effects.sellMultiplier") > 0, "虚空适应应新增独立售价乘区路径");
assert.ok(evaluate(context, "EPOCH_HABITATS.find(item => item.id === 'archive').effects.sellMultiplier") > 0, "纪元生态应新增独立售价乘区路径");

const baseSellBonus = evaluate(context, `
  getPrestigeBonuses({
    ...DEFAULT_STATE,
    currentRodIndex: 0
  }).sell
`);
const boostedSellBonus = evaluate(context, `
  getPrestigeBonuses({
    ...DEFAULT_STATE,
    activeConstellation: 'orion',
    stellarResonance: 'nebula',
    starSea: { traces: 0, activeRoute: null, completedRoutes: {}, routeRuns: {}, modules: { sail: 1, chart: 0, harbor: 0 } },
    voidTrench: { pearls: 0, selectedProtocol: 'steady', selectedDepth: 1, activeDive: null, maxDepth: 0, completedProtocols: {}, adaptations: { hull: 1, beacon: 0, gills: 0 } },
    epochFishery: { amber: 0, level: 0, habitats: { nursery: 0, reef: 0, archive: 1 } }
  }).sell
`);
assert.ok(boostedSellBonus >= baseSellBonus, "新增独立卖价乘区后，原 sell 加法桶不应回退");

const baseMarketPrice = evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    market: { nextRefresh: 0, prices: { carp: 1 }, previous: {} }
  });
  getMarketPrice(FISH_TYPES.find(item => item.id === 'carp'))
`);
const multipliedMarketPrice = evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    activeConstellation: 'orion',
    stellarResonance: 'nebula',
    starSea: { traces: 0, activeRoute: null, completedRoutes: {}, routeRuns: {}, modules: { sail: 1, chart: 0, harbor: 0 } },
    voidTrench: { pearls: 0, selectedProtocol: 'steady', selectedDepth: 1, activeDive: null, maxDepth: 0, completedProtocols: {}, adaptations: { hull: 1, beacon: 0, gills: 0 } },
    epochFishery: { amber: 0, level: 0, habitats: { nursery: 0, reef: 0, archive: 1 } },
    market: { nextRefresh: 0, prices: { carp: 1 }, previous: {} }
  });
  getMarketPrice(FISH_TYPES.find(item => item.id === 'carp'))
`);
assert.ok(multipliedMarketPrice > baseMarketPrice, "独立卖价乘区应在相同 sell 基础上继续抬高鱼价");

assert.ok(evaluate(context, "getRareSellMultiplier(FISH_TYPES.find(item => item.id === 'carp'))") === 1, "普通鱼不应吃高稀有专属卖价乘区");
assert.ok(evaluate(context, `
  getRareSellMultiplier(
    FISH_TYPES.find(item => item.id === 'dragon'),
    {
      ...DEFAULT_STATE,
      stellarResonance: 'nebula',
      starSea: { traces: 0, activeRoute: null, completedRoutes: {}, routeRuns: {}, modules: { sail: 0, chart: 1, harbor: 0 } },
      voidTrench: { pearls: 0, selectedProtocol: 'steady', selectedDepth: 1, activeDive: null, maxDepth: 0, completedProtocols: {}, adaptations: { hull: 0, beacon: 1, gills: 0 } },
      epochFishery: { amber: 0, level: 0, habitats: { nursery: 0, reef: 1, archive: 0 } }
    }
  )
`) > 1, "高稀有鱼应吃到专属卖价乘区");

const rareBasePrice = evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    market: { nextRefresh: 0, prices: { dragon: 1 }, previous: {} }
  });
  getMarketPrice(FISH_TYPES.find(item => item.id === 'dragon'))
`);
const rareBoostedPrice = evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    stellarResonance: 'nebula',
    starSea: { traces: 0, activeRoute: null, completedRoutes: {}, routeRuns: {}, modules: { sail: 0, chart: 1, harbor: 0 } },
    voidTrench: { pearls: 0, selectedProtocol: 'steady', selectedDepth: 1, activeDive: null, maxDepth: 0, completedProtocols: {}, adaptations: { hull: 0, beacon: 1, gills: 0 } },
    epochFishery: { amber: 0, level: 0, habitats: { nursery: 0, reef: 1, archive: 0 } },
    market: { nextRefresh: 0, prices: { dragon: 1 }, previous: {} }
  });
  getMarketPrice(FISH_TYPES.find(item => item.id === 'dragon'))
`);
assert.ok(rareBoostedPrice > rareBasePrice, "高稀有专属卖价乘区应进一步抬升高稀有鱼价格");

const toastSemantics = evaluate(context, `
(() => {
  __appendedElements.length = 0;
  showToast("smoke toast");
  const toast = __appendedElements[__appendedElements.length - 1];
  return {
    role: toast?.getAttribute("role"),
    live: toast?.getAttribute("aria-live")
  };
})()
`);
assert.equal(toastSemantics.role, "status", "toast should expose status semantics");
assert.equal(toastSemantics.live, "polite", "toast should announce politely");

const achievementOnlyMarketPrice = evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    achievements: { first_catch: true, gold_1000: true, rod_diamond: true, catch_100000: true, research_10: true },
    market: { nextRefresh: 0, prices: { carp: 1 }, previous: {} }
  });
  getMarketPrice(FISH_TYPES.find(item => item.id === 'carp'))
`);
assert.ok(achievementOnlyMarketPrice > baseMarketPrice, "只靠成就卖价奖励也应能抬高普通鱼售价");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    prestigeLevel: 5,
    achievements: { catch_100: true },
    ownedRods: [0, 1, 2, 3, 4],
    currentRodIndex: 4,
    autoFishing: false,
    totalCatches: 5000
  });
  doPrestige({ auto: true });
`);
assert.equal(evaluate(context, "state.autoFishing"), true, "每次转生后应自动恢复开启自动钓鱼");

assert.equal(evaluate(context, "typeof getStageGuidance"), "function", "需要提供统一的阶段攻略 helper");
assert.equal(evaluate(context, "typeof getActionPlan"), "function", "需要提供统一的作战路线 helper");

const stageGuidance = evaluate(context, "getStageGuidance()");
assert.equal(stageGuidance.length, 10, `阶段攻略应覆盖 10 个阶段，当前为 ${stageGuidance.length}`);

stageGuidance.forEach((item) => {
  assert.ok(item.focus && item.focus.length >= 6, `阶段 ${item.id} 需要有明确 focus`);
  assert.ok(Array.isArray(item.actions) && item.actions.length >= 3, `阶段 ${item.id} 需要至少 3 条优先动作`);
  assert.ok(item.graduateWhen && item.graduateWhen.length >= 6, `阶段 ${item.id} 需要有明确毕业条件`);
});

const epochGuide = stageGuidance.find(item => item.id === "epoch");
assert(epochGuide, "纪元阶段攻略缺失");
assert.ok(epochGuide.actions.some(action => /琥珀|生态|重构/.test(action)), "纪元阶段攻略需要明确提到琥珀、生态或重构");
["ring", "causal", "origin"].forEach(id => {
  const guide = stageGuidance.find(item => item.id === id);
  assert(guide, `Stage8-10 阶段攻略缺失：${id}`);
  assert.ok(guide.actions.some(action => /星环|因果|归源|纤维|贝壳|星种|谱系/.test(action)), `阶段 ${id} 需要明确高层资源或行动`);
});

assert.deepEqual(evaluate(context, `Object.keys(migrateState({}).cosmicRing.nodeLevels).sort()`), ["flow", "fold", "harbor", "lure", "market", "voyage"].sort(), "旧存档迁移应补齐星环节点等级");
assert.deepEqual(evaluate(context, `Object.keys(migrateState({}).causalTide.calibrations).sort()`), ["anchor", "edict", "loom", "seed"].sort(), "旧存档迁移应补齐因果校准");
assert.deepEqual(evaluate(context, `Object.keys(migrateState({}).originCosmos.lineages).sort()`), ["deep", "flow", "harbor", "law"].sort(), "旧存档迁移应补齐归源谱系");

const ringReadyState = evaluate(context, `
  migrateState({
    ...DEFAULT_STATE,
    epochFishery: { amber: 12, level: 3, habitats: { nursery: 3, reef: 3, archive: 3 } },
    lifetimeCatches: 1000000
  })
`);
assert.equal(evaluate(context, "isCosmicRingUnlocked")(ringReadyState), true, "纪元 Lv.3 应解锁星环织网");
assert.equal(evaluate(context, "getActionPlan")(ringReadyState).stage.id, "ring", "纪元稳定后作战路线应进入星环阶段");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    epochFishery: { amber: 12, level: 3, habitats: { nursery: 3, reef: 3, archive: 3 } },
    lifetimeCatches: 1000000
  });
  selectCosmicRingNode('flow');
  completeCosmicRingNode();
`);
assert.equal(evaluate(context, "state.cosmicRing.completedNodes.flow"), true, "星环节点完成后应记录首通");
assert.ok(evaluate(context, "state.cosmicRing.fibers") >= 24, "星环节点完成后应发放纤维");
evaluate(context, "upgradeCosmicRingNode('flow')");
assert.equal(evaluate(context, "state.cosmicRing.nodeLevels.flow"), 1, "星环纤维应可用于强化节点");
assert.ok(evaluate(context, "getHighLayerBonuses().speed") > 0, "星环节点等级应进入统一派生加成");

const causalReadyState = evaluate(context, `
  migrateState({
    ...DEFAULT_STATE,
    cosmicRing: { fibers: 120, activeNode: null, completedNodes: {}, nodeLevels: { flow: 1, lure: 0, market: 0, harbor: 0, voyage: 0, fold: 0 } }
  })
`);
assert.equal(evaluate(context, "isCausalUnlocked")(causalReadyState), true, "星环纤维达到门槛应解锁因果潮汐");
assert.equal(evaluate(context, "getActionPlan")(causalReadyState).stage.id, "causal", "星环毕业后作战路线应进入因果阶段");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    cosmicRing: { fibers: 120, activeNode: null, completedNodes: { flow: true }, nodeLevels: { flow: 1, lure: 0, market: 0, harbor: 0, voyage: 0, fold: 0 } },
    epochFishery: { amber: 8, level: 3, habitats: { nursery: 3, reef: 3, archive: 3 } }
  });
  startCausalReturn();
`);
assert.deepEqual(evaluate(context, "state.causalTide.activeReturn"), { law: "steady", depth: 1 }, "启动因果回潮应记录活动法则和深度");
assert.equal(evaluate(context, "state.cosmicRing.fibers"), 120, "因果回潮启动应保留星环资源");
assert.equal(evaluate(context, "state.epochFishery.level"), 0, "因果回潮启动应重置纪元及以下层级");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    cosmicRing: { fibers: 120, activeNode: null, completedNodes: { flow: true, lure: true, market: true, harbor: true, voyage: true, fold: true }, nodeLevels: { flow: 2, lure: 1, market: 1, harbor: 1, voyage: 1, fold: 1 } },
    causalTide: { shells: 0, selectedLaw: 'steady', selectedDepth: 1, activeReturn: { law: 'steady', depth: 1 }, maxDepth: 0, completedLaws: {}, calibrations: { anchor: 0, loom: 0, seed: 0, edict: 0 } },
    epochFishery: { amber: 8, level: 4, habitats: { nursery: 4, reef: 4, archive: 4 } }
  });
  completeCausalReturn();
`);
assert.ok(evaluate(context, "state.causalTide.shells") > 0, "完成因果回潮应发放贝壳");
assert.equal(evaluate(context, "state.causalTide.maxDepth"), 1, "完成因果回潮应记录最高深度");
assert.equal(evaluate(context, "state.causalTide.completedLaws.steady"), true, "完成因果回潮应记录法则首通");
evaluate(context, "upgradeCausalCalibration('anchor')");
assert.equal(evaluate(context, "state.causalTide.calibrations.anchor"), 1, "贝壳应可用于因果校准");
assert.ok(evaluate(context, `
  getCausalReturnEffects(migrateState({
    ...DEFAULT_STATE,
    causalTide: { shells: 0, selectedLaw: 'inverse', selectedDepth: 2, activeReturn: { law: 'inverse', depth: 2 }, maxDepth: 0, completedLaws: {}, calibrations: { anchor: 0, loom: 0, seed: 0, edict: 0 } }
  })).sellMultiplier
`) < 1, "因果回潮应通过统一惩罚 helper 影响售价乘区");

const originReadyState = evaluate(context, `
  migrateState({
    ...DEFAULT_STATE,
    causalTide: { shells: 24, selectedLaw: 'steady', selectedDepth: 1, activeReturn: null, maxDepth: 4, completedLaws: { steady: true }, calibrations: { anchor: 1, loom: 0, seed: 0, edict: 0 } }
  })
`);
assert.equal(evaluate(context, "isOriginUnlocked")(originReadyState), true, "因果贝壳或深度达到门槛应解锁归源");
assert.equal(evaluate(context, "getActionPlan")(originReadyState).stage.id, "origin", "因果毕业后作战路线应进入归源阶段");
assert.ok(evaluate(context, "calculateOriginSeedGain")(originReadyState) >= evaluate(context, "getCheapestOriginLineageCost")(originReadyState), "归源收益应至少够一次谱系升级");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    cosmicRing: { fibers: 120, activeNode: null, completedNodes: { flow: true, lure: true, market: true, harbor: true, voyage: true, fold: true }, nodeLevels: { flow: 1, lure: 1, market: 1, harbor: 1, voyage: 1, fold: 1 } },
    causalTide: { shells: 24, selectedLaw: 'steady', selectedDepth: 1, activeReturn: null, maxDepth: 4, completedLaws: { steady: true, inverse: true }, calibrations: { anchor: 1, loom: 0, seed: 0, edict: 0 } },
    epochFishery: { amber: 8, level: 4, habitats: { nursery: 3, reef: 3, archive: 3 } }
  });
  doOriginMigration();
`);
assert.equal(evaluate(context, "state.originCosmos.level"), 1, "归源航迁应提升归源等级");
assert.ok(evaluate(context, "state.originCosmos.seeds") >= 3, "归源航迁应发放可立即消费的星种");
assert.equal(evaluate(context, "state.cosmicRing.fibers"), 0, "归源航迁应重置星环资源");
assert.equal(evaluate(context, "state.causalTide.shells"), 0, "归源航迁应重置因果资源");
evaluate(context, "upgradeOriginLineage('flow'); selectOriginTrait('ring_flow')");
assert.equal(evaluate(context, "state.originCosmos.lineages.flow"), 1, "星种应可用于谱系培育");
assert.equal(evaluate(context, "state.originCosmos.lockedTraits.selected"), "ring_flow", "归源后应可锁定遗传特性");
assert.ok(evaluate(context, "getHighLayerBonuses().ringPower") > 0, "归源谱系和遗传特性应进入统一派生加成");

const earlyActionPlan = evaluate(context, `
  getActionPlan(migrateState({
    ...DEFAULT_STATE,
    gold: 150,
    inventory: { carp: 12 },
    ownedRods: [0],
    currentRodIndex: 0
  }))
`);
assert.equal(earlyActionPlan.stage.id, "core", "早期作战路线应指向普通轮次");
assert.equal(earlyActionPlan.actions.length, 3, "作战路线应提供 3 条聚焦优先级");
assert.ok(earlyActionPlan.actions[0].label.includes("购买"), "早期第一优先级应指向下一根鱼竿购买");
assert.ok(earlyActionPlan.actions.every(action => typeof action.percent === "number" && action.text), "每条作战路线都需要进度和行动说明");

const starSeaActionPlan = evaluate(context, `
  getActionPlan(migrateState({
    ...DEFAULT_STATE,
    stellarLevel: 3,
    starSea: { traces: 9, activeRoute: null, completedRoutes: {}, routeRuns: {}, modules: { sail: 0, chart: 0, harbor: 0 } }
  }))
`);
assert.equal(starSeaActionPlan.stage.id, "starsea", "高层作战路线应识别星海阶段");
assert.ok(starSeaActionPlan.actions.some(action => /航线|航迹|远征/.test(action.label + action.text)), "星海作战路线需要提到远征或航迹优先级");

evaluate(context, "renderOverviewSystems()");
evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    gold: 1000000,
    prestigeLevel: 20,
    ownedRods: [0, 1, 2, 3, 4, 5, 6, 7],
    currentRodIndex: 7,
    autoFishing: true
  });
  renderAll();
`);
const stageMapHtml = evaluate(context, "document.getElementById('stageMap').innerHTML");
const signalListHtml = evaluate(context, "document.getElementById('signalList').innerHTML");
const actionPlanStageText = evaluate(context, "document.getElementById('actionPlanStage').textContent");
const actionPlanListHtml = evaluate(context, "document.getElementById('actionPlanList').innerHTML");
const rodSkillDisplayText = evaluate(context, "document.getElementById('rodSkillDisplay').textContent");
const upgradeListHtml = evaluate(context, "document.getElementById('upgradeList').innerHTML");
const achievementListHtml = evaluate(context, "document.getElementById('achievementList').innerHTML");
assert.match(stageMapHtml, /核心/, "阶段卡片应渲染核心攻略信息");
assert.match(stageMapHtml, /毕业/, "阶段卡片应渲染毕业条件");
assert.match(stageMapHtml, /Stage 8/, "阶段总览应渲染 Stage 8 星环");
assert.match(stageMapHtml, /Stage 9/, "阶段总览应渲染 Stage 9 因果");
assert.match(stageMapHtml, /Stage 10/, "阶段总览应渲染 Stage 10 归源");
assert.match(signalListHtml, /作战手册/, "信号区应渲染阶段作战手册");
assert.match(signalListHtml, /1\./, "信号区应渲染分步骤攻略");
assert.ok(actionPlanStageText.length >= 2, "作战路线应渲染当前阶段标签");
assert.match(actionPlanListHtml, /action-plan-item/, "作战路线面板应渲染默认可见优先级卡片");
assert.match(actionPlanListHtml, /goal-fill/, "作战路线面板应包含进度条");
assert.match(rodSkillDisplayText, /技能/, "当前状态区应展示鱼竿技能");
assert.match(upgradeListHtml, /技能/, "鱼竿列表应展示各鱼竿技能说明");
assert.match(achievementListHtml, /长期奖励：/, "成就面板应展示长期奖励说明");

evaluate(context, `
  state = migrateState({
    ...DEFAULT_STATE,
    epochFishery: { amber: 12, level: 3, habitats: { nursery: 3, reef: 3, archive: 3 } },
    cosmicRing: { fibers: 120, activeNode: null, completedNodes: { flow: true }, nodeLevels: { flow: 1, lure: 0, market: 0, harbor: 0, voyage: 0, fold: 0 } },
    causalTide: { shells: 24, selectedLaw: 'steady', selectedDepth: 1, activeReturn: null, maxDepth: 4, completedLaws: { steady: true }, calibrations: { anchor: 1, loom: 0, seed: 0, edict: 0 } },
    originCosmos: { seeds: 3, level: 1, lineages: { flow: 1, deep: 0, harbor: 0, law: 0 }, lockedTraits: { selected: 'ring_flow' } }
  });
  renderPostStellarSystems();
`);
assert.match(evaluate(context, "document.getElementById('cosmicRingList').innerHTML"), /星环网络/, "星环面板应渲染节点网络入口");
assert.match(evaluate(context, "document.getElementById('causalTideList').innerHTML"), /因果潮汐/, "因果面板应渲染回潮入口");
assert.match(evaluate(context, "document.getElementById('originList').innerHTML"), /归源航迁/, "归源面板应渲染航迁入口");

console.log("endgame-balance-smoke passed");
