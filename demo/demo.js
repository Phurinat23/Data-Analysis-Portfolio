const byId = (id) => document.getElementById(id);
const buttons = [...document.querySelectorAll("[data-step]")];
const panels = [...document.querySelectorAll("[data-panel]")];
const ruleControls = [...document.querySelectorAll(".rule-grid input")];
const currency = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const accessKey = "payroll-portfolio-unlocked";
const demoCode = "PAYROLL-DEMO";
let evidence;
let imported = false;
let inputReviewed = false;
let reviewedResult;
let closed = false;

function setMessage(id, text, tone = "neutral") {
  const message = byId(id);
  message.textContent = text;
  message.dataset.tone = tone;
  message.hidden = text === "";
}

function changeStep(step) {
  for (const panel of panels) panel.hidden = panel.dataset.panel !== step;
  for (const button of buttons) {
    if (button.dataset.step === step) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }
  document.querySelector("[data-panel=" + step + "] h2").focus();
}

function renderStatus() {
  const status = closed ? "ปิดงวดแล้ว" : reviewedResult ? "ตรวจผลแล้ว" :
    inputReviewed ? "รอตรวจผลคำนวณ" : imported ? "รอยืนยันข้อมูล" : "รอลงข้อมูล";
  byId("period-status").textContent = status;
  byId("workspace-status").textContent = status;
  byId("attendance-table").hidden = !imported;
  byId("review-input").disabled = !imported || closed;
  byId("load-sample").disabled = closed;
  byId("choose-file").disabled = closed;
  for (const control of ruleControls) control.disabled = closed;
  byId("reset-policy").disabled = closed;
  byId("close-period").disabled = closed;
  document.querySelector('[data-step="calculate"]').disabled = !inputReviewed;
  document.querySelector('[data-step="slip"]').disabled = !reviewedResult;
}

async function enterWorkspace() {
  const response = await fetch("./files/calculation-results.json");
  if (!response.ok) throw new Error("Calculation results unavailable");
  evidence = await response.json();
  byId("new-period-travel").textContent = currency.format(evidence.future.travel) + " บาท";
  byId("login").hidden = true;
  byId("workspace").hidden = false;
  renderStatus();
  renderCalculation();
  byId("period-title").focus();
}

async function unlock() {
  const submit = byId("login-form").querySelector("button");
  submit.disabled = true;
  try {
    await enterWorkspace();
    sessionStorage.setItem(accessKey, "1");
  } catch {
    setMessage("login-message", "โหลดข้อมูลเดโมไม่ได้ กรุณาลองอีกครั้ง", "error");
  } finally {
    submit.disabled = false;
  }
}

byId("login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (byId("demo-code").value.trim().toUpperCase() !== demoCode) {
    setMessage("login-message", "รหัสไม่ถูกต้อง กรุณากรอก PAYROLL-DEMO", "error");
    byId("demo-code").focus();
    return;
  }
  setMessage("login-message", "");
  unlock();
});

byId("sign-out").addEventListener("click", () => {
  sessionStorage.removeItem(accessKey);
  location.reload();
});

for (const button of buttons) {
  button.addEventListener("click", () => changeStep(button.dataset.step));
}

function importAttendance(text) {
  const rows = text.trim().split(/\r?\n/).map((row) => row.split(",").map((field) => field.trim()));
  const header = ["employee_code", "work_days", "ot_1_5_hours"];
  if (rows.length !== 2 || rows[0].length !== header.length ||
      !header.every((field, column) => rows[0][column] === field)) {
    throw new Error("รูปแบบ CSV ไม่ตรงกับไฟล์ตัวอย่าง กรุณาดาวน์โหลดไฟล์ของงวดนี้");
  }
  const [employee, days, overtime] = rows[1];
  if (rows[1].length !== 3 || employee !== evidence.employee || days !== "18" || overtime !== "6") {
    throw new Error("เดโมนี้ใช้เฉพาะ DEMO-001 · 18 วัน · OT 6 ชั่วโมง");
  }
  imported = true;
  inputReviewed = false;
  reviewedResult = undefined;
  setMessage("import-message", "ตรวจผ่าน 1 รายการ · รหัส วันทำงาน และ OT ตรงกับเคสอ้างอิง", "success");
  renderStatus();
  renderCalculation();
}

byId("load-sample").addEventListener("click", async () => {
  const button = byId("load-sample");
  button.disabled = true;
  try {
    const response = await fetch("./files/attendance.csv");
    if (!response.ok) throw new Error("โหลดไฟล์ตัวอย่างไม่ได้ ลองใหม่หรือเลือกไฟล์ CSV");
    importAttendance(await response.text());
  } catch (error) {
    setMessage("import-message", error.message, "error");
  } finally {
    button.disabled = closed;
  }
});

byId("choose-file").addEventListener("click", () => byId("attendance-file").click());
byId("attendance-file").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) return;
  try {
    if (file.size > 4096) throw new Error("ไฟล์ใหญ่กว่าไฟล์ตัวอย่าง กรุณาใช้ CSV ของเดโม");
    importAttendance(await file.text());
  } catch (error) {
    setMessage("import-message", error.message, "error");
  } finally {
    event.target.value = "";
  }
});

byId("review-input").addEventListener("click", () => {
  inputReviewed = true;
  renderStatus();
  renderCalculation();
  changeStep("calculate");
});

function selectedKey() {
  const tax = Number(byId("include-tax").checked);
  const sso = Number(byId("include-sso").checked);
  const salary = byId("base-salary").checked;
  const travel = byId("base-travel").checked;
  if (!salary && !travel) return null;
  const basis = salary && travel ? "both" : salary ? "salary" : "travel";
  return String(tax) + String(sso) + "-" + basis;
}

function renderCalculation() {
  const key = selectedKey();
  const result = evidence.variants[key];
  byId("calculation-breakdown").hidden = !result;
  byId("basis-message").hidden = Boolean(result);
  byId("review-result").disabled = !result || !inputReviewed || closed;
  if (!result) return;
  for (const cell of byId("calculation-breakdown").querySelectorAll("[data-value]")) {
    cell.textContent = currency.format(result[cell.dataset.value]);
  }
}

function updatePolicy() {
  reviewedResult = undefined;
  renderStatus();
  renderCalculation();
}

for (const control of ruleControls) control.addEventListener("change", updatePolicy);
byId("reset-policy").addEventListener("click", () => {
  for (const control of ruleControls) control.checked = control.defaultChecked;
  updatePolicy();
});

byId("review-result").addEventListener("click", () => {
  const key = selectedKey();
  reviewedResult = evidence.variants[key];
  byId("slip-gross").textContent = currency.format(reviewedResult.gross);
  byId("slip-deductions").textContent = currency.format(reviewedResult.totalDeductions);
  byId("slip-net").textContent = currency.format(reviewedResult.net);
  byId("pdf-note").textContent = key === evidence.default ?
    "ยอดสุทธิในสลิปตรงกับค่าที่ตรวจในหน้านี้" :
    "PDF ใช้ค่ากรณีอ้างอิงและยอดสุทธิ 26,569.75 บาท หากต้องการเทียบตรงกัน ให้คืนค่ากรณีอ้างอิงก่อนยืนยันผล";
  renderStatus();
  changeStep("slip");
});

byId("close-period").addEventListener("click", () => {
  closed = true;
  byId("close-message").textContent = "ปิดงวดแล้ว · ใช้ผลที่ตรวจไว้";
  renderStatus();
  renderCalculation();
});

byId("save-a").addEventListener("click", () => {
  byId("save-a").disabled = true;
  byId("save-b").disabled = false;
  byId("conflict-message").textContent = "A บันทึกสำเร็จ · เลขรุ่นปัจจุบัน 8";
});
byId("save-b").addEventListener("click", () => {
  byId("save-b").disabled = true;
  byId("conflict-message").textContent = "ปฏิเสธการบันทึกจาก B เพราะยังใช้รุ่น 7 · ข้อมูลของ A ยังอยู่ในรุ่น 8";
});
byId("reset-conflict").addEventListener("click", () => {
  byId("save-a").disabled = false;
  byId("save-b").disabled = true;
  byId("conflict-message").textContent = "เลขรุ่นปัจจุบัน 7";
});

byId("preview-recovery").addEventListener("click", () => {
  byId("preview-recovery").disabled = true;
  byId("run-recovery").disabled = false;
  byId("recovery-message").textContent = "พบ 1 รายการที่จะเติมในสาขา A · สาขา B อยู่นอกขอบเขตการกู้";
});
byId("run-recovery").addEventListener("click", () => {
  byId("run-recovery").disabled = true;
  byId("restore-a").textContent = "ได้ OT คืน 6 ชั่วโมง";
  byId("restore-b").textContent = "OT 4 ชั่วโมงเท่าเดิม";
  byId("recovery-message").textContent = "กู้รายการของสาขา A แล้ว · รายการของสาขา B คงเดิม";
});
byId("reset-recovery").addEventListener("click", () => {
  byId("preview-recovery").disabled = false;
  byId("run-recovery").disabled = true;
  byId("restore-a").textContent = "—";
  byId("restore-b").textContent = "—";
  byId("recovery-message").textContent = "ยังไม่มีการกู้";
});

if (sessionStorage.getItem(accessKey) === "1") unlock();
