function convertDateToUnix(dateStr) {
  if (
    !dateStr ||
    dateStr === null ||
    dateStr === undefined ||
    dateStr.toString().trim() === "" ||
    ["n/a", "na", "-", "not available", "none"].includes(
      dateStr.toString().trim().toLowerCase()
    )
  ) {
    return 0;
  }

  let s = dateStr.toString().trim().replace(/\./g, "-").replace(/\//g, "-");

  // Case 1: DD-MMM-YY or DD-MMM-YYYY
  let m1 = s.match(/^(\d{2})-([A-Za-z]{3})-(\d{2,4})$/);
  if (m1) {
    let [, dd, mon, yy] = m1;
    mon = mon.toLowerCase();

    const months = {
      jan: "01", feb: "02", mar: "03", apr: "04",
      may: "05", jun: "06", jul: "07", aug: "08",
      sep: "09", oct: "10", nov: "11", dec: "12",
    };

    const mm = months[mon] || "01";

    // Convert 2-digit year → 20xx
    if (yy.length === 2) yy = "20" + yy;

    return Math.floor(new Date(`${yy}-${mm}-${dd}T00:00:00Z`).getTime() / 1000);
  }

  // Case 2: DD-MM-YYYY
  let m2 = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (m2) {
    const [, dd, mm, yyyy] = m2;
    return Math.floor(new Date(`${yyyy}-${mm}-${dd}T00:00:00Z`).getTime() / 1000);
  }

  // Case 3: YYYY-MM-DD
  let m3 = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m3) {
    const [, yyyy, mm, dd] = m3;
    return Math.floor(new Date(`${yyyy}-${mm}-${dd}T00:00:00Z`).getTime() / 1000);
  }

  // Fallback
  const ts = Date.parse(s);
  return isNaN(ts) ? 0 : Math.floor(ts / 1000);
}


// using for sanitizing Data inputs to avoid putting null values into the system
function sanitizeDateInput(dateStr) {
  if (
    !dateStr ||
    dateStr === null ||
    dateStr === undefined ||
    dateStr === "" ||
    dateStr === "-" ||
    dateStr.toString().trim().toLowerCase() === "null" ||
    dateStr.toString().trim().toLowerCase() === "n/a"
  ) {
    return null; // let caller handle it
  }
  return dateStr.toString().trim();
}

// ===============================================
// ⭐ Convert ANY date format → UNIX Timestamp (seconds)
// ===============================================
function convertDateToUnixinEntity(dateStr) {
  
  if (!dateStr) return 0;

  let s = dateStr.trim().replace(/\./g, "-").replace(/\//g, "-");

  // DD-MM-YYYY
  let dmy = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmy) {
    const [_, dd, mm, yyyy] = dmy;
    return Math.floor(new Date(`${yyyy}-${mm}-${dd}T00:00:00Z`).getTime() / 1000);
  }

  // YYYY-MM-DD
  let ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    const [_, yyyy, mm, dd] = ymd;
    return Math.floor(new Date(`${yyyy}-${mm}-${dd}T00:00:00Z`).getTime() / 1000);
  }

  // Fallback: JavaScript date parser
  const ts = Date.parse(s);
  if (!isNaN(ts)) {
    return Math.floor(ts / 1000);
  }

  return 0;
}




export {convertDateToUnix,convertDateToUnixinEntity}