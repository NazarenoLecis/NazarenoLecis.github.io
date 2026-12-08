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
  const clinicNurses = (shifts * a.nurseHours + groups * reviewHours) * 52 / x.hours;
  const clinicOss = shifts * a.ossHours * 52 / x.hours;
  const clinicStaff = (clinicNurses * nurse + clinicOss * oss) / M;
  const homeFte = visits => groups * visits * 52 * x.visitTime / 60 / x.hours;
  const homeNurses = homeFte(x.nurseVisits);
  const homeOss = homeFte(x.ossVisits);
  const home = (homeNurses * nurse + homeOss * oss) / M;
  const shared = Math.min(homeNurses, x.palNurses * pct(x.shared));
  const additional = x.palNurses - shared;
  const palliativeDoctors = x.palDoctors * x.doctorCost / M;
  const palliativeNurses = additional * nurse / M;
  const onCall = districts * x.palOther / M;
  const palliative = palliativeDoctors + palliativeNurses + onCall;
  const intensiveFte = x.users * x.days * x.minutes / 60 / x.hours;
  const intensive = intensiveFte * oss / M;
  const allHome = home + palliative + intensive;
  const nurses = clinicNurses + homeNurses + additional;
  const assistants = clinicOss + homeOss + intensiveFte;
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
  const training = x.trainees * x.tuition / M;
  const mental = districts * (x.psychologists * x.psychCost + x.psychiatrists * x.doctorCost) / M;
  const nutrition = districts * (x.dietitians * x.dietCost + x.nutrition * x.doctorCost) / M;
  const waiting = x.extraVisits * x.extraFee;
  const digital = x.aiUsers * x.license / M + x.booking;
  const employeesOnLeave = d.employees * pct(x.uptake);
  const prevention = employeesOnLeave * pct(x.newTests) * x.examCost / M;
  const timeValue = employeesOnLeave * pct(x.dayUsed) * x.dayCost / M;
  const cover = timeValue * pct(x.replacement);
  const stateCover = cover * d.publicEmployees / d.employees;
  const privateCover = cover - stateCover;

  // The reimbursed percentage of a bill and claims as a share of premiums are distinct.
  const eligible = d.outOfPocketM * pct(x.basket);
  const care = eligible * (1 + pct(x.volume));
  const claims = care * pct(x.refund);
  const premiums = claims / pct(x.lossRatio);
  const copay = care - claims;
  const displaced = eligible - copay;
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
  const services = raises + clinicStaff + allHome + operations + referrals + shortages
    + specialistPay + training + mental + nutrition + waiting + digital + prevention + x.regulator;
  const gross = services + stateCover + subsidy + stateEmployer;
  const budget = gross - savings;
  const total = budget + privatePremiums + privateCover - displaced;
  const facilities = newClinics * x.building / M;
  const backlog = x.backlog * x.extraFee;
  const start = facilities + x.digital + x.hospitals + x.equipment + backlog + x.onboarding;

  return {
    baseNurseCost: x.nurseCost, baseOssCost: x.ossCost, employerRise: x.payRise,
    nurseEmployerCost: nurse, ossEmployerCost: oss, effectiveHours: x.hours,
    ossHour: oss / x.hours, nurseHour: nurse / x.hours,
    clinics, newClinics, shifts, raises, clinicStaff, home, palliative, intensive, allHome,
    nurses, assistants, shared, additional, intensiveFte, ant, released,
    palliativeDoctors, palliativeNurses, onCall, physicians, premises, basicTests, helpline,
    operations, referrals, shortages, specialistPay, training, mental, nutrition, waiting, digital,
    employeesOnLeave, prevention, timeValue, cover, stateCover, privateCover,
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
