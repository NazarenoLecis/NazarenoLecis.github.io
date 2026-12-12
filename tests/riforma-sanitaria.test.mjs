import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scenario, simulate } from '../assets/riforma-sanitaria-model.js';

const file = new URL('../data/sanita-italia/riforma-sanitaria-v8.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8'));
const run = (changes = {}, index = 1) => simulate(data, { ...scenario(data, index), ...changes });
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.00001, a + ' != ' + b);

test('three scenarios include home care and residential cover (EUR millions)', () => {
  const expected = [[5864.744470, 5889.370830, 1916.721167], [15968.560239, 16574.913541, 5537.108682],
    [41342.980590, 42418.511847, 14530.0399335]];
  assert.equal(Object.keys(data.parameters).length, 105);
  expected.forEach(([budget, total, start], index) => {
    const z = run({}, index);
    near(z.budget, budget);
    near(z.total, total);
    near(z.start, start);
    near(z.savings, 0);
    near(z.premiums, z.privatePremiums + z.statePremiums);
    near(z.total, z.services + z.cover + z.newCare + z.fees);
  });
});

test('financing transfers do not change the aggregate or count premiums twice', () => {
  const r = run();
  near(r.premiums, (8745 + 3600) / 0.85);
  near(r.displaced, 7685 + 3600);
  near(run({tax: 100}).privatePremiums, 0);
  near(run({tax: 100}).total, r.total);
  near(run({employer: 0}).total, r.total);
  near(run({basket: 0, ltcUsers: 0}).premiums, 0);
  near(run({refund: 60}).outpatientClaims, 6996);
  near(run({refund: 90}).outpatientClaims, 10494);
});

test('shared nurses are bounded, the ANT comparison and unused hours are not expenses', () => {
  const r = run();
  near(r.shared, 1525);
  near(r.released, 1277120);
  near(run({nurseVisits: 0, shared: 100}).shared, 0);
  near(run({antCases: 0}).total, r.total);
  near(run({users: 0}).budget, r.budget - r.intensive - r.home + r.palliativeNurses);
  near(run({catchment: 15000}).home, r.home);
  near(run({catchment: 15000}).newClinics, 2128);
  near(run({payRise: 10}).budget, 14752.425704);
  near(run({payRise: 20}).budget, 17184.414774);
});

test('actual savings affect annual expenditure once, setup costs remain separate', () => {
  const r = run();
  const example = run(data.savingsExample);
  near(example.savings, 200);
  near(example.total, r.total - 200);
  near(example.budget, r.budget - 200);
  near(example.start, r.start);
  near(run({building: 0}).total, r.total);
  near(run({uptake: 0}).cover, 0);
});

test('employer costs include charges once and the targeted award is gross pay', () => {
  const z = run();
  near(z.ossEmployerCost, 43700);
  near(z.nurseEmployerCost, 57500);
  near(z.ossHour, 43700 / 1450);
  near(z.nurseHour, 57500 / 1450);
  near(z.intensive, z.ossHour * 900000 * 180 * (60 + 20) / 60 / 1e6);
  near(run({ossCost: 40000, payRise: 20}).ossEmployerCost, 48000);
  near(run({payRise: 0}).ossEmployerCost, z.baseOssCost);
  near(z.shortages, 291.6);
  near(run({priority: 90000, allowance: 2400}).shortages, z.shortages);
  near(run({charges: 0}).shortages, 216);
  near(run({charges: 0}).ossEmployerCost, z.ossEmployerCost);
  for (const key of ['ossCost','nurseCost','doctorCost','psychCost','dietCost']) {
    assert.match(data.parameters[key].it[0], /costo aziendale/);
    assert.match(data.parameters[key].en[0], /employer cost/);
  }
});

test('full coverage serves the historical target once and adds travel to direct hours', () => {
  const z = run();
  assert.equal(z.reach, 100);
  assert.equal(z.served, data.observed.unmetSelfCare65_2019);
  assert.equal(z.nursingRecipients, 450000);
  near(z.ossContact, 162e6);
  near(z.ossTravel, 54e6);
  near(z.nurseContact, 7.8e6);
  near(z.nurseTravel, 3.9e6);
  near(z.ossWork / 1450, z.intensiveFte);
  near(z.nurseWork / 1450, z.homeNurses);
  near(z.nurses, z.clinicNurses + z.homeNurses + z.additional);
  near(z.allHome, 7251.946121);
  near(run({days: 365}).ossWork, 438e6);
  near(run({transit: 0}).ossWork, z.ossContact);
  near(run({coverage: 50}).ossWork, z.ossWork / 2);
  near(run({coverage: 50}).nurseWork, z.nurseWork / 2);
  const none = run({coverage: 0});
  near(none.allHome, none.palliative);
  near(none.shared, 0);
  near(none.intensiveFte, 0);
  near(run({minutes: 0}).ossTravel, 0);
  near(run({visitTime: 0}).nurseTravel, 0);
});

test('headcounts, qualification times and retention set multi-year intakes only once', () => {
  const z = run();
  assert.deepEqual([z.nurseHires, z.ossHires], [21274,154864]);
  assert.deepEqual([z.ossCohorts,z.nurseCohorts,z.specialistCohorts], [5,3,4]);
  assert.deepEqual([z.ossIntake,z.nurseIntake,z.specialistIntake], [193580,26593,12500]);
  assert.deepEqual([z.ossAnnual,z.nurseAnnual,z.specialistAnnual], [38716,8865,3125]);
  near(z.training, (193580 + 26593 * 3 + 12500 * 2) * 5000 / 1e6);
  const ready = run({qualifiedOss: 200000, qualifiedNurses: 50000, readySpecialists: 10000});
  near(ready.training, 0);
  near(ready.start, z.start - z.training - z.placementSetup);
  near(ready.placementSetup, 0);
  near(ready.budget, z.budget);
  near(run({success: 100}).nurseIntake, z.nurseHires);
  near(run({years: 3}).nurseAnnual, z.nurseIntake);
  near(run({specialistYears: 1}).specialistCohorts, 5);
  near(run({specialists: 0}).nurseHires, z.nurseHires);
  near(run({partTime: 100}).ossHires, Math.ceil(z.assistants));
});

test('cash conversion is voluntary, capped by delivered care and neutral for aggregate costs', () => {
  const base = run(), z = run({redirect: 20});
  near(base.converted, 0);
  near(z.overlap, 225000);
  near(z.perFamily, 551.53 * 6 * .2);
  near(z.converted, 148.9131);
  near(z.budget, base.budget - z.converted);
  near(z.total, base.total);
  near(z.gross, base.gross);
  for (const key of ['coverage','matched','months','minutes','days']) near(run({redirect: 20, [key]: 0}).converted, 0);
  const capped = run({matched: 100, redirect: 100, months: 12, days: 1, minutes: 5, transit: 0});
  near(capped.converted, capped.intensive);
});

test('residential claims replace private payments and only the premium loading adds to aggregate costs', () => {
  const z = run(), none = run({ltcUsers: 0});
  near(z.ltcBills, 4800);
  near(z.ltcClaims, 3600);
  near(z.ltcMonthlyBenefit, 1500);
  near(z.ltcPatient, 500);
  near(z.ltcHouseholdYear, 6000);
  near(z.ltcGapBefore, 800);
  near(z.ltcGapAfter, 0);
  near(run({ltcFee: 3000}).ltcGapAfter, 300);
  near(z.ltcPremiums, 3600 / .85);
  near(z.ltcEmployeeMonth, 6.51904648);
  near(z.employeeWithout, none.employeeMonth);
  near(z.displaced - none.displaced, 3600);
  near(z.total - none.total, z.ltcFees);
  near(z.premiums - none.premiums, z.ltcPremiums);
  near(z.budget - none.budget, z.statePremiums - none.statePremiums);
  near(none.ltcPatient, 2000);
  near(run({ltcFee: 3000}).ltcPatient, 1500);
  near(run({ltcMonths: 6}).ltcClaims, 1800);
  near(run({ltcCap: 0}).premiums, none.premiums);
  near(run({tax: 100}).ltcEmployeeMonth, 0);
  near(run({lossRatio: 100}).total, run({lossRatio: 100, ltcUsers: 0}).total);
});

test('recognition fills vacancies and reduces full degrees without changing ongoing payroll', () => {
  const base = run();
  const recognised = run({recognisedNurses: 1000, bridgeSetup: 2});
  assert.equal(recognised.recognisedUsed, 1000);
  assert.equal(recognised.nurseHires, base.nurseHires);
  assert.equal(recognised.nurseGap, base.nurseGap - 1000);
  assert.equal(recognised.fewerEntrants, 1250);
  assert.equal(recognised.nurseIntake, base.nurseIntake - 1250);
  near(recognised.budget, base.budget);
  near(recognised.start - base.start, 2 + recognised.nurseTraining - base.nurseTraining - 1250 * base.nursingGrant / 1e6);
  const remaining = run({qualifiedNurses: base.nurseHires - 1, recognisedNurses: 90000});
  assert.equal(remaining.recognisedUsed, 1);
  assert.equal(remaining.nurseReady, base.nurseHires);
  assert.equal(remaining.nurseIntake, 0);
});

test('record keeping, assigned tasks and supervision share only actual scheduled reviews', () => {
  const base = run();
  const values = {reviewCases: 100000, digitalMinutes: 3, aideMinutes: 4, supervisionMinutes: 1};
  const allForCare = run(values);
  const mixed = run({...values, rosterShare: 50});
  near(mixed.recordsHours, 5000);
  near(mixed.aideHours, 400000 / 60);
  near(mixed.supervisionHours, 100000 / 60);
  near(mixed.netNurseHours, 10000);
  near(mixed.rosterHours, 5000);
  near(mixed.patientHours, 5000);
  near(allForCare.patientHours, 10000);
  near(allForCare.nurses, base.nurses);
  near(mixed.nurses - base.nurses, -5000 / 1450);
  near(mixed.aideFte, (400000 / 60) / 1450);
  near(mixed.aidePayroll, mixed.aideFte * 44000 * 1.15 / 1e6);
  near(mixed.budget - base.budget, mixed.aidePayroll - 5000 * base.nurseHour / 1e6);
  near(allForCare.budget - base.budget, allForCare.aidePayroll);
  near(mixed.assistants, base.assistants);
  near(mixed.allHome, base.allHome);
  near(mixed.savings, base.savings);
  const atCap = run({...values, reviewCases: 10000000});
  assert.equal(atCap.reviewsUsed, atCap.reviewLimit);
  assert.equal(atCap.reviewLimit, 7662720);
  const rework = run({reviewCases: 600, digitalMinutes: -3, supervisionMinutes: 8});
  near(rework.rosterHours, -30);
  near(rework.supervisionHours, 0);
  near(rework.patientHours, 0);
  near(rework.nurses - base.nurses, 30 / 1450);
  const supervision = run({reviewCases: 600, aideMinutes: 1, supervisionMinutes: 3});
  near(supervision.netNurseHours, -20);
  near(supervision.aideHours, 10);
  near(run({...values, reviewCases: 0}).aidePayroll, 0);
});

test('the v3 to v6 snapshots still produce their original headline totals', () => {
  for (const version of [3, 4, 5, 6]) {
    const url = new URL('../data/sanita-italia/riforma-sanitaria-v' + version + '.json', import.meta.url);
    const old = JSON.parse(readFileSync(url, 'utf8'));
    const r = simulate(old, scenario(old));
    near(r.budget, [15528.149444, 15528.149444, 15735.649444, 15881.324444][version - 3]);
    near(r.total, 16526.863541);
    near(r.start, [4557.795, 4557.795, 5179.501, 5537.108682][version - 3]);
    assert.ok(Object.values(r).every(Number.isFinite));
  }
});

test('ordinary placements recur, extra places are funded once, and neither replaces staff', () => {
  const base = run(), zero = run({placementShare: 0});
  near(base.nursingOrdinary, 20000 * 1400 * 9.06 / 1e6);
  near(base.ossOrdinary, 30000 * 450 * 7.37 / 1e6);
  near(base.placementNet, 353.175);
  near(base.placementSetup, (26593 * 1400 * 9.06 + 193580 * 450 * 7.37) / 1e6);
  near(base.start - zero.start, 979.313682);
  near(base.budget - zero.budget, 353.175);
  for (const key of ['total','savings','nurses','assistants','training','nurseTotalHours','ossTotalHours','services']) {
    near(base[key], zero[key]);
  }
  near(run({specialists: 0, years: 10}).placementSetup, base.placementSetup);
  const extraOnly = run({regularNursing: 0, regularOss: 0});
  near(extraOnly.placementNet, 0);
  near(extraOnly.placementSetup, base.placementSetup);
  near(run({placementShare: 60}).placementSetup, 1174.753514);
  near(run({placementShare: 60, nursingHoursPaid: 0, ossHoursPaid: 400}).placementGross, 8.84 * 400 * 30000 / 1e6);
});

test('existing placement funds are capped and extra tutor costs use real resources', () => {
  const base = run(), withCover = run({placementCredit: 27.5, tutorCost: 10});
  near(withCover.placementBudget, 335.675);
  near(withCover.budget - base.budget, -17.5);
  near(withCover.total - base.total, 10);
  near(withCover.start, base.start);
  const capped = run({placementCredit: 500});
  near(capped.placementOffset, 353.175);
  near(capped.placementNet, 0);
  near(capped.budget, run({placementShare: 0}).budget);
  near(run({redirect: 20, placementCredit: 500}).total, base.total);
});

test('entry pay includes fixed allowances and the thirteenth month once per occupation', () => {
  const x = scenario(data);
  const { nursing, oss } = data.assumptions.entryPayComponents;
  const sum = parts => Object.values(parts).reduce((a,b) => a + b, 0);
  near(sum(nursing), x.nursingGrossPay);
  near(sum(oss), x.ossGrossPay);
  near(x.nursingGrossPay, 24918.93 + 2076.58 + 1000 + 87.79 * 12 + 433.82);
  near(x.ossGrossPay, 21545.34 + 1795.45 + 43.51 * 12 + 9.55 * 13);
  const original = run({payRise: 0});
  near(original.nursingFullHourly, x.nursingGrossPay / (156 * 12));
  near(original.ossFullHourly, x.ossGrossPay / (156 * 12));
  assert.deepEqual([original.nursingRate50, original.nursingRate60, original.ossRate50, original.ossRate60],
    [7.87, 9.45, 6.41, 7.69]);
  const z = run();
  near(z.nursingFullHourly, 1.15 * original.nursingFullHourly);
  near(z.ossFullHourly, 1.15 * original.ossFullHourly);
  near(run({nursingGrossPay: 40000}).ossRate, z.ossRate);
  near(run({ossGrossPay: 20000}).nursingRate, z.nursingRate);
  const costly = run({nurseCost: 70000, ossCost: 50000, hours: 1650, charges: 40});
  near(costly.nursingRate, z.nursingRate);
  near(costly.ossRate, z.ossRate);
});

test('comparing two allowance rates changes the public budget once and keeps care hours unchanged', () => {
  const a = run(), b = run({placementShare: 60});
  assert.equal(a.placementShare, 50);
  for (const [result, share] of [[a,50],[b,60]]) {
    for (const k of ['nursingRate','ossRate','nursingMonth','ossMonth','nursingGrant','ossGrant','placementGross','placementSetup']) {
      near(result[k], a[k + share]);
      near(result[k], b[k + share]);
    }
  }
  assert.deepEqual([a.nursingRate,a.ossRate,b.nursingRate,b.ossRate], [9.06,7.37,10.87,8.84]);
  assert.deepEqual([a.nursingMonth,b.nursingMonth,a.ossMonth,b.ossMonth], [1268.4,1521.8,1031.8,1237.6]);
  assert.deepEqual([a.nursingGrant,b.nursingGrant,a.ossGrant,b.ossGrant], [12684,15218,3316.5,3978]);
  near(a.nursingMonthDelta,253.4);
  near(a.nursingGrantDelta,2534);
  near(a.placementGrossDelta,70.525);
  near(a.placementSetupDelta,195.439832);
  near(b.budget - a.budget, a.placementGrossDelta);
  near(b.start - a.start, a.placementSetupDelta);
  for (const key of ['nurses','assistants','training','savings','total','ossTotalHours','nurseTotalHours']) {
    near(a[key],b[key]);
  }
});

test('a change in the example month leaves annual and rollout costs unchanged', () => {
  const a = run(), b = run({placementMonthHours: 0}), c = run({placementMonthHours: 80});
  near(b.nursingMonth,0);
  near(b.ossMonth,0);
  near(c.nursingMonth,80 * 9.06);
  near(c.ossMonth60,80 * 8.84);
  for (const k of ['budget','total','start','placementGross','nursingGrant','ossGrant']) {
    near(b[k],a[k]);
    near(c[k],a[k]);
  }
  const short = run({nursingHoursPaid: 20, ossHoursPaid: 0});
  near(short.nursingMonth,20 * short.nursingRate);
  near(short.ossMonth,0);
});

test('the v7 snapshot retains its former partial-leave calculation', () => {
  const data = JSON.parse(readFileSync(new URL('../data/sanita-italia/riforma-sanitaria-v7.json', import.meta.url), 'utf8'));
  const run = (changes = {}, i = 1) => simulate(data, { ...scenario(data, i), ...changes });
  near(run().budget, 15868.673137);
  near(run().total, 16455.433541);
  const prior = JSON.parse(readFileSync(new URL('../data/sanita-italia/riforma-sanitaria-v6.json', import.meta.url), 'utf8'));
  assert.equal(data.assumptions.preventiveLeaveDays, 0.5);
  for (const i of [0, 1, 2]) {
    const old = simulate(prior, scenario(prior, i));
    const updated = run({}, i);
    near(updated.leaveHours8h, [2.4, 3, 4][i]);
    near(updated.employeesOnLeave, old.employeesOnLeave);
    near(updated.prevention, old.prevention);
    near(updated.start, old.start);
    for (const key of ['timeValue', 'cover', 'stateCover', 'privateCover']) {
      near(updated[key], old[key] / 2);
    }
    near(old.budget - updated.budget, old.stateCover - updated.stateCover);
    near(old.total - updated.total, old.cover - updated.cover);
  }
  const r = run();
  near(r.timeValue, 714.3);
  near(r.cover, 71.43);
  near(r.cover, r.stateCover + r.privateCover);
  near(run({dayUsed: 100}).leaveHours8h, 4);
  near(run({dayUsed: 50}).leaveHours8h, 2);
  near(run({dayUsed: 0}).cover, 0);
  near(run({dayUsed: 100, replacement: 100}).cover, r.employeesOnLeave * 0.5 * 200 / 1e6);
  near(run({replacement: 0}).total, r.total - r.cover);
  near(run({uptake: 0}).prevention, 0);
});

test('check-ups use one full half-day and include self-employed workers once', () => {
  assert.equal(data.assumptions.preventiveLeaveDays, 0.5);
  assert.ok(!Object.hasOwn(data.parameters, 'dayUsed'));
  for (const i of [0, 1, 2]) {
    const x = scenario(data, i);
    const r = run({}, i);
    near(r.leaveHours8h, 4);
    near(run({dayUsed: 50}, i).leaveHours8h, 4);
    near(r.workerCheckups, r.employeesOnLeave + r.independentCheckups);
    near(r.workerCheckups, data.observed.workers * x.uptake / 100);
    near(r.additionalCheckups, r.workerCheckups * x.newTests / 100);
    near(r.prevention, r.additionalCheckups * x.examCost / 1e6);
    near(r.timeValue, r.employeesOnLeave * x.dayCost / 2e6);
    near(r.cover, r.stateCover + r.privateCover);
    near(r.cover, r.timeValue * x.replacement / 100);
  }
  const r = run();
  near(r.employeesOnLeave, 9524000);
  near(r.independentCheckups, 2657500);
  near(r.prevention, 438.534);
  near(r.cover, 95.24);
  near(r.stateCover, 16.86841);
  near(r.privateCover, 78.37159);
  near(run({uptake: 100, independentUptake: 100}).workerCheckups, data.observed.workers);
  near(run({uptake: 0, independentUptake: 0}).prevention, 0);
});

test('self-employed uptake affects tests, while only employees need paid cover', () => {
  const r = run();
  const employees = run({independentUptake: 0});
  const independent = run({uptake: 0});
  near(independent.cover, 0);
  near(independent.timeValue, 0);
  near(independent.prevention, 95.67);
  near(employees.prevention, 342.864);
  near(employees.cover, r.cover);
  near(employees.start, r.start);
  near(r.prevention, employees.prevention + independent.prevention);
  near(r.budget - employees.budget, independent.prevention);
  near(r.total - employees.total, independent.prevention);
  near(run({replacement: 0}).total, r.total - r.cover);
  near(run({newTests: 0}).cover, r.cover);
});
