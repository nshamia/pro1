const config = window.APP_CONFIG;
if (!config?.SUPABASE_URL || !config?.SUPABASE_KEY) {
  throw new Error("إعدادات Supabase غير موجودة. أنشئ ملف app-config.js من app-config.example.js.");
}

// استخدم publishable/anon key فقط، ولا تستخدم service_role key في المتصفح.
const db = supabase.createClient(config.SUPABASE_URL, config.SUPABASE_KEY);
let employees = [];

const $ = id => document.getElementById(id);
const say = text => {
  $("msg").textContent = text;
  if ($("appMsg")) $("appMsg").textContent = text;

  const alert = $("alert");
  alert.textContent = text;
  alert.hidden = !text;
  clearTimeout(say.timer);
  if (text) {
    say.timer = setTimeout(() => {
      alert.hidden = true;
    }, 6000);
  }
};

async function run(query) {
  try {
    const { data, error } = await query;
    if (error) {
      say(`حدث خطأ: ${error.message}`);
      return null;
    }
    return data ?? true;
  } catch (error) {
    say(`تعذر تنفيذ العملية: ${error.message || "خطأ غير متوقع"}`);
    return null;
  }
}

function row(values, actions) {
  const tr = document.createElement("tr");
  for (const v of values) tr.insertCell().textContent = v ?? "";
  const cell = tr.insertCell();
  cell.className = "actions";
  for (const [label, fn] of actions) {
    const b = document.createElement("button");
    b.className = label === "حذف" ? "btn btn-danger" : "btn btn-secondary";
    b.textContent = label;
    b.onclick = fn;
    cell.append(b);
  }
  return tr;
}

async function remove(table, id) {
  if (!confirm("هل تريد حذف هذا السجل؟")) return;
  if (await run(db.from(table).delete().eq("id", id))) load();
}

async function load() {
  const emps = await run(db.from("employees").select("*").order("name"));
  const sals = await run(db.from("salaries").select("*, employees(name)").order("pay_date", { ascending: false }));
  if (!emps || !sals) return;
  employees = emps;

  $("employeeCount").textContent = emps.length;
  $("salaryCount").textContent = sals.length;
  $("salaryTotal").textContent = sals.reduce((sum, s) => sum + Number(s.amount || 0), 0).toLocaleString("ar-SA", {
    style: "currency",
    currency: "USD"
  });

  $("empRows").replaceChildren(...emps.map(e => row([
    e.name,
    e.position,
    e.email,
    Number(e.base_salary || 0).toLocaleString("ar-SA", { style: "currency", currency: "USD" })
  ], [
    ["تعديل", () => {
      for (const k of ["id", "name", "position", "email", "base_salary"]) $("empForm").elements[k].value = e[k] ?? "";
    }],
    ["حذف", () => remove("employees", e.id)]
  ])));

  $("salRows").replaceChildren(...sals.map(s => row(
    [s.employees?.name, Number(s.amount).toFixed(2), s.pay_date],
    [["حذف", () => remove("salaries", s.id)]]
  )));

  $("salForm").elements.employee_id.replaceChildren(
    new Option("اختر الموظف", ""), ...emps.map(e => new Option(e.name, e.id)));
  updateSalaryLimit();
}

function updateSalaryLimit() {
  const employeeId = $("salForm").elements.employee_id.value;
  const employee = employees.find(e => String(e.id) === String(employeeId));
  const amountInput = $("salForm").elements.amount;
  amountInput.removeAttribute("max");
}

function onSubmit(formId, handler) {
  $(formId).addEventListener("submit", async ev => {
    ev.preventDefault();
    say("");
    const form = ev.target;
    if (await handler(Object.fromEntries(new FormData(form)))) form.reset();
  });
}

onSubmit("loginForm", v => run(db.auth.signInWithPassword(v)));

onSubmit("empForm", async ({ id, ...v }) => {
  v.email = v.email || null;
  v.base_salary = Number(v.base_salary);
  const ok = await run(id ? db.from("employees").update(v).eq("id", id)
                          : db.from("employees").insert(v));
  if (ok) { $("empForm").elements.id.value = ""; load(); }
  return ok;
});

onSubmit("salForm", async v => {
  const employee = employees.find(e => String(e.id) === String(v.employee_id));
  const amount = Number(v.amount);

  if (!employee) {
    say("اختر موظفاً صحيحاً.");
    return false;
  }
  if (employee.base_salary == null) {
    say("حدد الراتب الأساسي للموظف أولاً.");
    return false;
  }
  if (amount > Number(employee.base_salary)) {
    say(`لا يمكن إضافة راتب أكبر من الراتب الأساسي (${Number(employee.base_salary).toLocaleString("ar-SA")}).`);
    return false;
  }

  const ok = await run(db.from("salaries").insert(v));
  if (ok) load();
  return ok;
});

$("salForm").elements.employee_id.addEventListener("change", updateSalaryLimit);
$("empForm").addEventListener("reset", () => $("empForm").elements.id.value = "");
$("logout").onclick = async () => { await db.auth.signOut(); location.reload(); };

db.auth.onAuthStateChange((_event, session) => {
  $("loginBox").hidden = !!session;
  $("app").hidden = !session;
  // setTimeout avoids a deadlock when querying inside this callback
  if (session) setTimeout(load, 0);
});
