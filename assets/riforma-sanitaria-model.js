// Annual amounts are EUR millions, except where a variable specifies another unit.
// Calculate with the unrounded headcounts. Formatting belongs to the article.
const M = 1e6;
const pct = n => n / 100;

export function scenario(data, index = 1) {
  return Object.fromEntries(Object.entries(data.parameters).map(([id, field]) => [id, field.values[index]]));
}

export function simulate(data, x) {
  const d = data.observed;
  const a = data.assumptions;
  const groups = Math.ceil(d.population / a.zone);
  const districts = Math.ceil(d.population / 100000);
  const hubs = Math.ceil(d.population / M);
  const clinics = Math.ceil(d.population / x.catchment);
  const newClinics = Math.max(0, clinics - d.plannedClinics);
  const shifts = Math.max(0, clinics - x.staffed);
  // Base annual employer costs include charges. The pay scenario assumes that
  // charges scale proportionately. Gross employee earnings are not an input.
  const nurse = x.nurseCost * (1 + pct(x.payRise));
  const oss = x.ossCost * (1 + pct(x.payRise));
  const raises = ((d.nursesFull + d.nursesPart * pct(x.partTime)) * x.nurseCost
    + (d.ossFull + d.ossPart * pct(x.partTime)) * x.ossCost) * pct(x.payRise) / M;

  // Smaller clinics change the opening shifts, not the demand for home visits.
  const reviewHours = a.weeklyReviews * a.nurseMinutes / 60 + a.coordinationHours;
  const released = groups * 52 * (a.weeklyReviews * pct(a.replacedPercent)
    * a.physicianMinutes / 60 - a.coordinationHours);
  // Only scheduled chronic-care reviews can release time. Keep clinic cover,
  // home calls and travel outside the calculation. A negative net means rework.
  const reviewLimit = groups * a.weeklyReviews * 52;
  const reviewsUsed = Math.min(x.reviewCases ?? 0, reviewLimit);
  const recordsHours = reviewsUsed * (x.digitalMinutes ?? 0) / 60;
  const aideHours = reviewsUsed * (x.aideMinutes ?? 0) / 60;
  const supervisionHours = aideHours > 0 ? reviewsUsed * (x.supervisionMinutes ?? 0) / 60 : 0;
  const netNurseHours = recordsHours + aideHours - supervisionHours;
  const rosterHours = netNurseHours > 0 ? netNurseHours * pct(x.rosterShare ?? 0) : netNurseHours;
  const patientHours = netNurseHours - rosterHours;
  const clinicNurses = ((shifts * a.nurseHours + groups * reviewHours) * 52 - rosterHours) / x.hours;
  const aideFte = aideHours / x.hours;
  const aideEmployerCost = (x.aideCost ?? 0) * (1 + pct(x.payRise));
  const aidePayroll = aideFte * aideEmployerCost / M;
  const clinicOss = shifts * a.ossHours * 52 / x.hours;
  const clinicStaff = (clinicNurses * nurse + clinicOss * oss) / M;
  // The target is unmet personal care need. A nurse visits a subset of the
  // same people. Only additional hours are costed, with one trip per visit.
  const served = Math.round(x.users * pct(x.coverage));
  const nursingRecipients = Math.round(served * pct(x.nurseShare));
  const ossCalls = x.minutes > 0 ? served * x.days : 0;
  const nurseCalls = x.visitTime > 0 ? nursingRecipients * x.nurseVisits : 0;
  const ossContact = ossCalls * x.minutes / 60;
  const nurseContact = nurseCalls * x.visitTime / 60;
  const ossTravel = ossCalls * x.transit / 60;
  const nurseTravel = nurseCalls * x.transit / 60;
  const ossWork = ossContact + ossTravel;
  const nurseWork = nurseContact + nurseTravel;
  const homeNurses = nurseWork / x.hours;
  const home = homeNurses * nurse / M;
  const shared = Math.min(homeNurses, x.palNurses * pct(x.shared));
  const additional = x.palNurses - shared;
  const palliativeDoctors = x.palDoctors * x.doctorCost / M;
  const palliativeNurses = additional * nurse / M;
  const onCall = districts * x.palOther / M;
  const palliative = palliativeDoctors + palliativeNurses + onCall;
  const intensiveFte = ossWork / x.hours;
  const intensive = intensiveFte * oss / M;
  const allHome = home + palliative + intensive;
  const nurses = clinicNurses + homeNurses + additional;
  const assistants = clinicOss + intensiveFte;
  // This is a separate benchmark. Adding it to palliative care would count visits twice.
  const ant = x.antCases * x.antCost / M;

  const physicians = newClinics * 52 * x.doctorHours * x.doctorRate / M;
  const premises = newClinics * x.overhead / M;
  const basicTests = newClinics * 52 * x.tests * x.testCost / M;
  const helpline = d.population * x.phone / M;
  const operations = physicians + premises + basicTests + helpline;
  const referrals = hubs * x.hub + newClinics * x.travel / M;
  const shortages = x.priority * x.allowance * (1 + pct(x.charges)) / M;
  const specialistPay = x.specialists * x.supplement / M;
  // Use the existing mix of part-time/full-time contracts by occupation.
  // FTEs set payroll. People, not FTEs, determine recruitment and course places.
  const hires = (fte, full, part) => Math.ceil(fte * (full + part) / (full + part * pct(x.partTime)));
  const nurseHires = hires(nurses, d.nursesFull, d.nursesPart);
  const ossHires = hires(assistants, d.ossFull, d.ossPart);
  const otherNursesReady = Math.min(nurseHires, x.qualifiedNurses);
  const recognisedUsed = Math.min(nurseHires - otherNursesReady, x.recognisedNurses ?? 0);
  const nurseReady = otherNursesReady + recognisedUsed;
  const ossReady = Math.min(ossHires, x.qualifiedOss);
  const nurseGap = nurseHires - nurseReady;
  const ossGap = ossHires - ossReady;
  const nurseIntake = Math.ceil(100 * nurseGap / x.success);
  const fewerEntrants = Math.ceil(100 * (nurseGap + recognisedUsed) / x.success) - nurseIntake;
  const ossIntake = Math.ceil(100 * ossGap / x.success);
  const nurseCohorts = x.years - a.nurseYears + 1;
  const ossCohorts = x.years - a.ossYears + 1;
  const nurseAnnual = Math.ceil(nurseIntake / nurseCohorts);
  const ossAnnual = Math.ceil(ossIntake / ossCohorts);
  // Reserve the entire course for each intake. This cost ends after rollout.
  const nurseTraining = nurseIntake * a.nurseYears * x.tuition / M;
  const ossTraining = ossIntake * a.ossYears * x.tuition / M;
  // Specialist qualifications are for registered nurses, never extra employees.
  const specialistGap = Math.max(0, x.specialists - x.readySpecialists);
  const specialistIntake = Math.ceil(100 * specialistGap / x.success);
  const specialistCohorts = x.years - x.specialistYears + 1;
  const specialistAnnual = Math.ceil(specialistIntake / specialistCohorts);
  const specialistTraining = specialistIntake * x.specialistYears * x.tuition / M;
  const training = nurseTraining + ossTraining + specialistTraining;
  // Ordinary cohorts recur annually. At steady state each intake generates a
  // full course of certified hours across overlapping classes. The extra
  // initial intakes are instead funded once, using unrounded cohort totals.
  // The occupational benchmarks are fixed gross earnings, independent of
  // employer costs and of the effective hours used to plan shifts.
  const placementShare = x.placementShare ?? 0;
  const placementMonthHours = x.placementMonthHours ?? 0;
  const nursingGrossPay = x.nursingGrossPay ?? 0;
  const ossGrossPay = x.ossGrossPay ?? 0;
  const annualDivisor = (a.placementMonthlyDivisor ?? 156) * 12;
  const nursingFullHourly = nursingGrossPay * (1 + pct(x.payRise)) / annualDivisor;
  const ossFullHourly = ossGrossPay * (1 + pct(x.payRise)) / annualDivisor;
  const nursingHoursPaid = x.nursingHoursPaid ?? 0;
  const ossHoursPaid = x.ossHoursPaid ?? 0;
  const nursingMonthHours = Math.min(placementMonthHours, nursingHoursPaid);
  const ossMonthHours = Math.min(placementMonthHours, ossHoursPaid);
  const money = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const rate = (hourly, share) => money(hourly * pct(share));
  function allowances(share) {
    // v5 specified one flat amount. Keep archived inputs reproducible.
    const flat = x.placementShare == null ? x.placementRate ?? 0 : null;
    const nursingRate = flat ?? rate(nursingFullHourly, share);
    const ossRate = flat ?? rate(ossFullHourly, share);
    const nursingMonth = money(nursingRate * nursingMonthHours);
    const ossMonth = money(ossRate * ossMonthHours);
    const nursingGrant = money(nursingRate * nursingHoursPaid);
    const ossGrant = money(ossRate * ossHoursPaid);
    const nursingOrdinary = nursingGrant * (x.regularNursing ?? 0) / M;
    const ossOrdinary = ossGrant * (x.regularOss ?? 0) / M;
    const placementGross = nursingOrdinary + ossOrdinary;
    const nursingRollout = nursingGrant * nurseIntake / M;
    const ossRollout = ossGrant * ossIntake / M;
    return { nursingRate, ossRate, nursingMonth, ossMonth, nursingGrant, ossGrant,
      nursingOrdinary, ossOrdinary, placementGross, nursingRollout, ossRollout,
      placementSetup: nursingRollout + ossRollout };
  }
  const half = allowances(50);
  const sixty = allowances(60);
  const selected = placementShare === 50 ? half : placementShare === 60 ? sixty : allowances(placementShare);
  const { placementGross, placementSetup } = selected;
  const placementOffset = Math.min(placementGross, x.placementCredit ?? 0);
  const placementNet = placementGross - placementOffset;
  const tutorCost = x.tutorCost ?? 0;
  const palWork = additional * x.hours;
  const nurseHomeTotal = nurseWork + palWork;
  const nurseTotalHours = nurses * x.hours;
  const ossTotalHours = assistants * x.hours;
  const mental = districts * (x.psychologists * x.psychCost + x.psychiatrists * x.doctorCost) / M;
  const nutrition = districts * (x.dietitians * x.dietCost + x.nutrition * x.doctorCost) / M;
  const waiting = x.extraVisits * x.extraFee;
  const digital = x.aiUsers * x.license / M + x.booking;
  // The self-employed include independent professionals. Keep the published
  // worker total intact despite rounding of the two Istat components.
  const employeesOnLeave = d.employees * pct(x.uptake);
  const independentCheckups = (d.workers - d.employees) * pct(x.independentUptake ?? 0);
  const workerCheckups = employeesOnLeave + independentCheckups;
  const additionalCheckups = workerCheckups * pct(x.newTests);
  const prevention = additionalCheckups * x.examCost / M;
  // Only historical snapshots allowed partial leave. The current entitlement
  // is a single half-day for each employee attending a check-up.
  const leaveDaysPerUser = (a.preventiveLeaveDays ?? 1)
    * (data.parameters.dayUsed ? pct(Math.min(100, Math.max(0, x.dayUsed))) : 1);
  const leaveHours8h = leaveDaysPerUser * 8;
  const timeValue = employeesOnLeave * leaveDaysPerUser * x.dayCost / M;
  const cover = timeValue * pct(x.replacement);
  const stateCover = cover * d.publicEmployees / d.employees;
  const privateCover = cover - stateCover;

  // The reimbursed percentage of a bill and claims as a share of premiums are distinct.
  const eligible = d.outOfPocketM * pct(x.basket);
  const care = eligible * (1 + pct(x.volume));
  const outpatientClaims = care * pct(x.refund);
  const copay = care - outpatientClaims;
  // Only existing, unreimbursed household bills outside the first basket.
  // The monthly ceiling applies to eligible spending, before the refund rate.
  const ltcBills = x.ltcUsers * x.ltcMonths * x.ltcFee / M;
  const ltcMonthlyBenefit = x.ltcUsers ? Math.min(x.ltcFee, x.ltcCap) * pct(x.refund) : 0;
  const ltcPatient = x.ltcFee - ltcMonthlyBenefit;
  // Household illustration only. The €1,200 monthly contribution is not a national income estimate.
  const ltcGapBefore = Math.max(0, x.ltcFee - 1200);
  const ltcGapAfter = Math.max(0, ltcPatient - 1200);
  const ltcHouseholdYear = ltcPatient * x.ltcMonths;
  const ltcClaims = x.ltcUsers * x.ltcMonths * ltcMonthlyBenefit / M;
  const ltcPremiums = ltcClaims / pct(x.lossRatio);
  const ltcFees = ltcPremiums - ltcClaims;
  const ltcContribution = ltcPremiums * (1 - pct(x.tax)) * M / d.workers;
  const ltcEmployeeMonth = ltcContribution * (1 - pct(x.employer)) / 12;
  const premiumsWithout = outpatientClaims / pct(x.lossRatio);
  const claims = outpatientClaims + ltcClaims;
  const premiums = claims / pct(x.lossRatio);
  const displaced = eligible - copay + ltcClaims;
  const fees = premiums - claims;
  const insurance = premiums - displaced;
  const subsidy = premiums * pct(x.tax);
  const contribution = (premiums - subsidy) * M / d.workers;
  const employer = contribution * pct(x.employer);
  const employee = contribution - employer;
  const stateEmployer = employer * d.publicEmployees / M;
  const privateEmployer = employer * (d.employees - d.publicEmployees) / M;
  const employees = employee * d.employees / M;
  const independent = contribution * (d.workers - d.employees) / M;
  const privatePremiums = privateEmployer + employees + independent;

  const hospitalSavings = x.bedDays * x.perDay / M;
  const edSavings = x.edVisits * x.perEd / M;
  const testSavings = x.duplicates * x.perTest / M;
  const hoursSaved = x.extraHours * x.perHour / M;
  const savings = hospitalSavings + edSavings + testSavings + hoursSaved;
  const services = raises + clinicStaff + aidePayroll + allHome + operations + referrals + shortages
    + specialistPay + mental + nutrition + waiting + digital + prevention + x.regulator + tutorCost;
  const gross = services + stateCover + subsidy + stateEmployer + placementNet;
  // A cash transfer is a financing source, not a reduction in resources used.
  // Never offset more than the value of the daily help actually provided.
  const overlap = ossCalls ? Math.round(served * pct(x.matched)) : 0;
  const concurrentMonths = Math.min(x.months, x.days);
  const perRecipient = served ? intensive * M / served : 0;
  const transferValue = rate => Math.min(perRecipient, concurrentMonths * d.monthlyAllowance2026 * pct(rate));
  const perFamily = transferValue(x.redirect);
  const converted = overlap * perFamily / M;
  const exampleConverted = overlap * transferValue(20) / M;
  const healthBudget = gross - savings;
  const budget = healthBudget - converted;
  // The new payment to students is matched by a household receipt. No
  // placement hours are deducted from staff requirements or booked as savings.
  const total = healthBudget - placementNet + privatePremiums + privateCover - displaced;
  const facilities = newClinics * x.building / M;
  const backlog = x.backlog * x.extraFee;
  const bridgeSetup = x.bridgeSetup ?? 0;
  const start = bridgeSetup + facilities + x.digital + x.hospitals + x.equipment + backlog + x.onboarding + training + placementSetup;

  return {
    ...selected, placementShare, placementMonthHours, nursingMonthHours, ossMonthHours,
    nursingGrossPay, ossGrossPay, nursingFullHourly, ossFullHourly,
    nursingRate50: half.nursingRate, nursingRate60: sixty.nursingRate,
    ossRate50: half.ossRate, ossRate60: sixty.ossRate,
    nursingMonth50: half.nursingMonth, nursingMonth60: sixty.nursingMonth,
    ossMonth50: half.ossMonth, ossMonth60: sixty.ossMonth,
    nursingGrant50: half.nursingGrant, nursingGrant60: sixty.nursingGrant,
    ossGrant50: half.ossGrant, ossGrant60: sixty.ossGrant,
    nursingMonthDelta: money(sixty.nursingMonth - half.nursingMonth),
    nursingGrantDelta: money(sixty.nursingGrant - half.nursingGrant),
    placementGross50: half.placementGross, placementGross60: sixty.placementGross,
    placementSetup50: half.placementSetup, placementSetup60: sixty.placementSetup,
    placementGrossDelta: sixty.placementGross - half.placementGross,
    placementSetupDelta: sixty.placementSetup - half.placementSetup,
    placementOffset, placementNet, tutorCost, placementBudget: placementNet + tutorCost,
    regularNursing: x.regularNursing ?? 0, regularOss: x.regularOss ?? 0,
    nursingHoursPaid, ossHoursPaid,
    recognisedUsed, fewerEntrants, reviewsUsed, reviewLimit, recordsHours, aideHours, supervisionHours,
    netNurseHours, rosterHours, patientHours, aideFte, aideEmployerCost, aidePayroll, bridgeSetup,
    specialistGap, specialistIntake, specialistAnnual, specialistCohorts, specialistTraining,
    overlap, concurrentMonths, perFamily, converted, exampleConverted, healthBudget,
    served, nursingRecipients, ossCalls, nurseCalls, ossContact, nurseContact, ossTravel, nurseTravel,
    ossWork, nurseWork, homeNurses, clinicNurses, clinicOss, palWork, nurseHomeTotal, nurseTotalHours, ossTotalHours,
    nurseHires, ossHires, nurseReady, ossReady, nurseGap, ossGap, nurseIntake, ossIntake, nurseCohorts, ossCohorts,
    nurseAnnual, ossAnnual, nurseTraining, ossTraining, perHundred: Math.ceil(10000 / x.success), reach: x.coverage, horizon: x.years, completion: x.success,
    baseNurseCost: x.nurseCost, baseOssCost: x.ossCost, employerRise: x.payRise,
    nurseEmployerCost: nurse, ossEmployerCost: oss, effectiveHours: x.hours,
    ossHour: oss / x.hours, nurseHour: nurse / x.hours,
    clinics, newClinics, shifts, raises, clinicStaff, home, palliative, intensive, allHome,
    nurses, assistants, shared, additional, intensiveFte, ant, released,
    palliativeDoctors, palliativeNurses, onCall, physicians, premises, basicTests, helpline,
    operations, referrals, shortages, specialistPay, training, mental, nutrition, waiting, digital,
    employeesOnLeave, independentCheckups, workerCheckups, additionalCheckups, leaveHours8h,
    prevention, timeValue, cover, stateCover, privateCover,
    ltcGapBefore, ltcGapAfter, ltcBills, ltcMonthlyBenefit, ltcPatient, ltcHouseholdYear, ltcClaims, ltcPremiums, ltcFees,
    ltcContribution, ltcEmployeeMonth, premiumsWithout, employeeWithout: employee / 12 - ltcEmployeeMonth,
    ltcRemaining: ltcBills - ltcClaims, outpatientClaims,
    eligible, care, claims, premiums, copay, displaced, fees, insurance, subsidy,
    contribution, employee, employer, stateEmployer, privateEmployer, employees, independent,
    privatePremiums, hospitalSavings, edSavings, testSavings, hoursSaved, savings,
    services, gross, budget, total, facilities, backlog, start,
    oversight: x.regulator, digitalSetup: x.digital, hospitals: x.hospitals, equipment: x.equipment,
    onboarding: x.onboarding, newCare: care - eligible, employeeMonth: employee / 12,
    employerMonth: employer / 12, statePremiums: subsidy + stateEmployer,
    publicShare: 100 * budget / d.publicHealthM, extraShifts: shifts - newClinics
  };
}
