// src/ai/semantic/semanticTextGenerator.js

/**
 * Convert ANY candidate submission_data object from Django
 * into a clean, meaningful, natural-language semantic summary.
 *
 * This summary is used for:
 * - embedding generation
 * - semantic search
 * - RAG context
 */

// export function generateSemanticText(sub) {
//   if (!sub || typeof sub !== "object") {
//     return "No candidate data available.";
//   }

//   // 🟦 Basic identity fields
//   const name = sub.Name || "Unknown";
//   const email = sub.Email || "";
//   const phone = sub.Phone || "";
//   const role = sub.Role_Type || "Unknown role";
//   const status = sub.status || sub.Status || "Unknown status";
//   const location = sub.Location || "";
//   const state = sub.State || "";
//   const country = sub.Country || "";
//   const notice = sub["Notice Period Days"] ?? sub.Notice_Period_Days ?? "";
//   const servingNotice = sub["Serving Notice Period"] ?? sub.Serving_Notice_Period ?? "";
//   const lastWorking = sub["Last Working Day"] ?? sub.Last_Working_Day ?? "";

//   // 🟦 Languages
//   const languages =
//     Array.isArray(sub["Languages Known"]) && sub["Languages Known"].length > 0
//       ? sub["Languages Known"].join(", ")
//       : "";

//   // 🟦 Tech Experience extraction (nested objects)
//   let techSummary = "";
//   if (sub.Tech_Experience && typeof sub.Tech_Experience === "object") {
//     const roles = Object.keys(sub.Tech_Experience);

//     for (const r of roles) {
//       const exp = sub.Tech_Experience[r];
//       techSummary += ` For role ${r}, technical skills include: `;

//       if (typeof exp === "object") {
//         for (const field of Object.keys(exp)) {
//           const val = exp[field];

//           if (Array.isArray(val)) {
//             techSummary += `${field}: ${val.join(", ")}. `;
//           } else if (typeof val === "object") {
//             // rating + experience objects
//             const rating = val.rating ? `rating ${val.rating}` : "";
//             const xp = val.experience ? `experience ${val.experience}` : "";
//             techSummary += `${field}: ${rating} ${xp}. `;
//           } else {
//             techSummary += `${field}: ${val}. `;
//           }
//         }
//       }
//     }
//   }

//   // 🟦 Education Summary
//   let eduSummary = "";
//   if (Array.isArray(sub.Education_History)) {
//     for (const edu of sub.Education_History) {
//       eduSummary += `Studied ${edu.Qualification || ""} in ${edu.Specialisation || ""} at ${
//         edu.University || ""
//       }. Score ${edu.Score || ""}. `;
//     }
//   }

//   // 🟦 Professional Experience
//   let profSummary = "";
//   if (Array.isArray(sub.Professional_Experience)) {
//     for (const exp of sub.Professional_Experience) {
//       profSummary += `Worked as ${exp.Role || ""} at ${exp.Organisation || ""} in ${
//         exp.Location || ""
//       }. `;
//       if (exp.Responsibilities) {
//         profSummary += `Responsibilities: ${exp.Responsibilities}. `;
//       }
//       if (exp.CTC_INR) {
//         profSummary += `CTC: ${exp.CTC_INR}. `;
//       }
//     }
//   }

//   // 🟦 Notes (optional)
//   let notes = "";
//   if (Array.isArray(sub.notes_history)) {
//     const joined = sub.notes_history
//       .map((n) => n.note)
//       .filter(Boolean)
//       .join(", ");
//     if (joined) notes = `Candidate notes: ${joined}. `;
//   }

//   // 🟦 Compile final semantic text
//   const finalText = `
//     Candidate ${name} applying for the role ${role}.
//     Status: ${status}. Based in ${location}, ${state}, ${country}.
//     Contact: ${email} ${phone ? "phone " + phone : ""}.
//     Languages known: ${languages}.
//     Notice period: ${notice}. Serving notice: ${servingNotice}.
//     Last working day: ${lastWorking}.

//     Technical summary:
//     ${techSummary}

//     Education background:
//     ${eduSummary}

//     Professional experience:
//     ${profSummary}

//     ${notes}
//   `
//     .replace(/\s+/g, " ") // clean spacing
//     .trim();

//   return finalText;
// }

// export default generateSemanticText;

// src/ai/semantic/generateSemanticText.js

export function generateSemanticText(md) {
  if (!md || typeof md !== "object") {
    return "candidate details not available";
  }

  // Basic identity
  const name = md.candidate_name || "unknown";
  const role = md.job_title || "unknown role";
  const location = md.current_location || "";
  const stage = md.current_stage || "";
  const experience = md.experience || "";
  const salary = md.expected_salary || "";
  const nationality = md.nationality || "";
  const gender = md.gender || "";
  const education = md.school_college || "";
  const recruiter = md.recruiter || "";
  const appliedOn = md.applied_on || "";
  const source = md.source || "";
  const phone = md.phone || "";
  const email = md.email || "";

  // Skills list → string
  const skills = Array.isArray(md.skills)
    ? md.skills.join(", ")
    : "";

  // Previous companies
  const companies = md.previous_company || "";

  // Build optimized semantic text
  const text = `
    ${name} is a ${role}.
    Skills: ${skills}.
    Experience: ${experience} months.
    Location: ${location}. 
    Current Stage: ${stage}. 
    Previous Companies: ${companies}.
    Education: ${education}. 
    Gender: ${gender}. 
    Nationality: ${nationality}. 
    Recruiter: ${recruiter}. 
    Expected Salary: ${salary}. 
    Applied On: ${appliedOn}. 
    Contact: email ${email}, phone ${phone}. 
    Source: ${source}.
  `
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

  return text;
}

export default generateSemanticText;




