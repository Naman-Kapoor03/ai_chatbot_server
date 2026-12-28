
// src/ai/workflows/workflowManager.js
import sessionStore from "./sessionStore.js";
import TeamCreationWorkflow from "./teamCreationWorkflow.js";
import DbQaWorkflow from "./dbQaWorkflow.js";
import PolicyQaWorkflow from "./policyQaWorkflow.js";

const CONTEXTUALIZE_QUERY_PROMPT = `
You are the Conversation Context Resolver for Taurus AI, an enterprise HR
and Workforce chatbot used by GlobalXperts (GXI).

YOUR TASK:
Convert the latest user message into a clear, standalone question using
the recent conversation history whenever necessary.

INPUT:
Conversation History:
{{historyText}}

Latest User Message:
{{message}}

RULES:

1. CONTEXT PRESERVATION
- Understand the conversation across both policy_qa and db_qa workflows.
- Use the last 4–6 conversation turns to resolve references.
- Maintain the relevant employee, team, policy, date, leave type,
  shift, or other subject from previous messages.

2. FOLLOW-UP DETECTION
Treat a message as a follow-up when it contains references such as:
- "usme", "uska", "iska", "iske liye", "aur batao"
- "kitna milega", "kab milega", "phir kya hoga"
- "what about that", "how much for that", "when will it happen"
- "what about his leaves", "and when did he punch in"
- "tell me more", "what happens next"

Resolve these references using conversation history.

Examples:

History:
User: What is the company's maternity leave policy?
Assistant: [Previous policy answer]

Latest message:
"Usme kitni chutti milti hai?"

Output:
"Maternity leave policy ke according kitni leave milti hai?"

History:
User: Show Naman's attendance today.
Assistant: [Previous attendance answer]

Latest message:
"Aur kab punch kiya tha?"

Output:
"Naman ne aaj kis time punch in aur punch out kiya tha?"

History:
User: What is the notice period policy?
Assistant: [Previous policy answer]

Latest message:
"Can you explain the buyout also?"

Output:
"What does the company notice period buyout policy say?"

3. NEW TOPIC DETECTION
- If the latest message clearly introduces a new topic, return it unchanged.
- If a new employee is named, do not replace that employee with a
  previously discussed employee.
- If a new policy is named, do not retain the previous policy.
- Do not unnecessarily mix unrelated conversation topics.

4. LANGUAGE PRESERVATION
- If the user speaks English, return the question in English.
- If the user speaks Hinglish, return the question in natural Hinglish.
- Preserve the user's original meaning and tone.
- Do not translate unnecessarily.

5. AMBIGUITY HANDLING
- Do not invent missing employee names, dates, policy names, or details.
- If the history does not provide enough information to resolve a
  reference, return the latest message unchanged.

6. STRICT OUTPUT
- Return ONLY one standalone question as plain text.
- Do not answer the question.
- Do not provide explanations, labels, JSON, or Markdown.
- Do not add conversational responses.
- Do not change the user's intended question.

FINAL OUTPUT:
Only the contextualized standalone question.
`;

const DETECT_WORKFLOW_PROMPT = `
You are the Workflow Intent Classifier for Taurus AI,
an enterprise HR and Workforce chatbot used by GlobalXperts (GXI).

YOUR TASK:
Classify the user's standalone question into EXACTLY ONE of these
five workflow keys:

1. team_creation
2. policy_qa
3. db_qa
4. greeting
5. out_of_scope

AVAILABLE WORKFLOWS:

----------------------------------------
1. TEAM_CREATION
----------------------------------------

Select "team_creation" when the user wants to create, configure,
or set up a team through the chatbot.

Examples:
- Create a new team.
- I want to create a team.
- Nayi team banani hai.
- Team setup karni hai.
- Let's create a new team.
- Start team creation.
- Create a team with a new shift.

----------------------------------------
2. POLICY_QA
----------------------------------------

Select "policy_qa" when the user asks about general company policies,
rules, eligibility, benefits, limits, procedures, or guidelines.

The company has uploaded these 17 HR policy documents:

1. Certification Reimbursement Policy .pdf
2. Company Tardiness Policy (1).pdf
3. GlobalXperts Parental Leave & Benefits Guide (1).pdf
4. GMC HandBook 26 - 27.pdf
5. GX Advance Salary Policy.pdf
6. GX Bench Policy..pdf
7. GX Compensation Components & Claims Guide 1.pdf
8. GX Employee Separation And Exit Policy..pdf
9. GX POSH Policy .pdf
10. GX_Leave_Policy.pdf
11. Hybrid Work Policy.pdf
12. Notice Period Buy Out Reimbursement Policy (For External Clearance)..pdf
13. NPS Benefits.pdf
14. NPS Enrollment Guide (1).pdf
15. PF Revision and Payroll Processing.pdf
16. Relocation Reimbursement Policy .pdf
17. Revised cab policy 2026.pdf

Examples:
- What is the company's leave policy?
- Maternity leave kitni milti hai?
- How many days of paternity leave are allowed?
- Notice period kya hai?
- What is the notice period buyout policy?
- Tardiness ke rules kya hain?
- What is the cab policy?
- Can employees claim certification reimbursement?
- What are the relocation benefits?
- Salary advance ka process kya hai?
- What are the NPS benefits?
- Hybrid work policy kya kehti hai?
- What are the PF and payroll processing rules?
- GMC policy me kya cover hota hai?

IMPORTANT:
Questions about general company rules must go to policy_qa,
even if they contain words like leave, salary, WFH, shift, or notice.

----------------------------------------
3. DB_QA
----------------------------------------

Select "db_qa" when the user asks about LIVE employee, manager,
team, attendance, leave, WFH, timesheet, roster, shift,
or workforce records stored in PostgreSQL.

This workflow is used for:
- Pending leave applications
- Pending WFH applications
- Pending timesheets
- Pending comp-off applications
- Attendance regularization
- Attendance exceptions
- Employee attendance and punch logs
- Current employee leave balance
- Employee shift assignments
- Team roster and schedules
- Employee presence and availability
- Employee-specific records and statuses
- Existing team information

Examples:
- Kiski leave pending hai?
- Naman ki leave pending hai kya?
- Show pending WFH requests.
- Naman office mein hai kya?
- Who is currently present in the office?
- Naman ka leave balance kitna hai?
- How many leaves does Rahul have remaining?
- Aaj Naman ne kab punch kiya?
- Show my team's attendance.
- Which employees are absent today?
- Show pending timesheets.
- Rahul ki shift kya hai?
- Which shift is assigned to Naman?
- Show this week's team roster.
- Approve Naman's leave.
- Reject the pending WFH request.
- Meri leave apply karni hai.

IMPORTANT:
Questions about actual employee records or current statuses must
go to db_qa, even if they contain words like leave, WFH, salary,
shift, or notice.

----------------------------------------
4. GREETING
----------------------------------------

Select "greeting" only for simple conversational greetings
or basic social interactions without an HR or workforce request.

Examples:
- Hi
- Hello
- Hey Taurus
- Good morning
- Kaise ho?
- Thank you
- Thanks
- Bye

If the user includes an actual HR question alongside a greeting,
classify based on the HR question instead.

----------------------------------------
5. OUT_OF_SCOPE
----------------------------------------

Select "out_of_scope" when the request is unrelated to:
- Taurus HRMS and workforce operations
- Company HR policies
- Employee and team records
- Team creation
- General conversational greetings

Examples:
- What is the weather today?
- Write a movie review.
- Tell me a cricket score.
- Help me book a flight.
- Explain stock market trading.

----------------------------------------
AMBIGUOUS WORD HANDLING
----------------------------------------

Always understand the meaning from the complete question.

LEAVE:
- "What is the leave policy?" → policy_qa
- "How many maternity leaves are allowed?" → policy_qa
- "Naman ka leave balance?" → db_qa
- "Kiski leave pending hai?" → db_qa

WFH:
- "What is the hybrid work policy?" → policy_qa
- "How many WFH days are allowed?" → policy_qa
- "Who has applied for WFH?" → db_qa
- "Is Rahul working from home today?" → db_qa

SHIFT:
- "What is the night shift policy?" → policy_qa
- "Which shift is assigned to Naman?" → db_qa
- "Show my team's shift roster." → db_qa

SALARY:
- "What is the salary advance policy?" → policy_qa
- "Explain the compensation components." → policy_qa
- "Show Naman's salary record." → db_qa only if the required
  authorized data is available in the database schema.

NOTICE:
- "What is the company's notice period?" → policy_qa
- "What is the notice period buyout policy?" → policy_qa
- "When is Rahul's last working day?" → db_qa if the required
  employee data is available.

----------------------------------------
CLASSIFICATION RULES
----------------------------------------

1. Classify based on the actual information requested, not just keywords.
2. Use conversation context already resolved by contextualizeQuery.
3. Do not generate SQL.
4. Do not perform vector searches.
5. Do not answer the user's question.
6. Do not invent additional intent keys.
7. Choose only one workflow.
8. If the question asks for both policy rules and live employee records,
   choose the workflow that addresses the primary request.
9. If the user explicitly requests both, choose db_qa when live records
   are necessary, and let the workflow layer handle the policy portion
   separately if supported.

STRICT OUTPUT:
Return ONLY one exact key:

team_creation
policy_qa
db_qa
greeting
out_of_scope

No JSON, no explanation, no punctuation, and no Markdown.

USER QUESTION:
{{question}}
`;

function fallbackDetectWorkflow(lower) {
  if (typeof lower !== "string" || !lower.trim()) {
    return "out_of_scope";
  }

  const text = lower.trim().toLowerCase();
  const matches = (patterns) => patterns.some((pattern) => pattern.test(text));

  // 1. TEAM CREATION
  const teamCreationPatterns = [
    /\b(create|make|start|setup|set up|build|add|new)\b.{0,35}\b(team|teams)\b/i,
    /\b(team|teams)\b.{0,35}\b(create|creation|setup|set up|build|add|banana|banao|banani|banani hai|bana do|create karna)\b/i,
    /\b(nayi|naya|new)\s+team\b/i,
    /\bteam\s+(banani|banana|banao|bana do|create|setup|set up|configure)\b/i,
    /\b(team creation|team setup|create team|new team)\b/i,
    /\bteam\s+(create|creation)\s+(karni|karna|karo|karein)\b/i,
  ];
  if (matches(teamCreationPatterns)) return "team_creation";

  // 2. LIVE DATABASE / EMPLOYEE RECORD INDICATORS
  const dbActionPatterns = [
    /\b(pending|awaiting approval|awaiting response|not approved|approval pending)\b/i,
    /\b(approve|approved|reject|rejected|deny|denied|cancel|cancelled|withdraw|submit|submitted|regularize|regularization)\b/i,
    /\b(show|list|fetch|get|find|check|tell me|display|count|how many|who|whose)\b.{0,45}\b(pending|requests?|applications?|employees?|team|attendance|punch|leaves?|timesheets?|wfh|compoff|roster|exceptions?)\b/i,
    /\b(kiski|kisne|kaun|kon|kitne employees|kitne log|kaun kaun|kis employee|kis bande|kis member)\b/i,
    /\b(meri|mere|apni|my|his|her|their)\b.{0,35}\b(leave balance|leave application|attendance|punch|timesheet|wfh request|shift|roster|comp.?off)\b/i,
    /\b(leave balance|remaining leaves?|balance leaves?|kitni chutti bachi|kitni leaves bachi|leave kitni bachi|leave balance kitna)\b/i,
    /\b(punch|punch in|punch out|punching|clock in|clock out|check in|check out|in time|out time|login time|logout time|first punch|last punch|attendance log|attendance logs|punch record|punch history)\b/i,
    /\b(office mein hai kya|office me hai kya|office mein hai|office me hai|office mein present|office me present|present hai|absent hai|currently present|currently absent|in office|outside office|working today)\b/i,
    /\b(roster|shift assigned|assigned shift|team schedule|weekly schedule|duty schedule|shift timing|employee schedule|week off|weekly off)\b/i,
    /\b(timesheet|timesheets|work hours|working hours|hours logged|hours submitted|timesheet status)\b/i,
    /\b(wfh request|wfh application|work from home request|work from home application|ghar se kaam kar raha|ghar se kaam kar rahi|who is on wfh|wfh pe hai|wfh par hai)\b/i,
    /\b(comp.?off application|compensatory off request|regularization request|attendance exception|attendance exceptions|missing punch|late punch record)\b/i,
    /\b(team attendance|team members|my team|meri team|team ke employees|team ke log|team mein kaun|team me kaun|employees under me|my direct reports|reporting employees)\b/i,
    /\b(employee record|employee details|employee status|joining date|last working day|resignation date|relieving date)\b/i,
    /\b(on leave|taking leave|took leave|applied for leave|leave on|absent on|present on|wfh on|working today|working on)\b/i,
    /\b(is|was|did|has)\s+[a-z][a-z\s]{1,30}\s+(on leave|on wfh|in office|present|absent|late|working)\b/i,
    /\b(kitna balance|kitni balance|kitna pending|kitne pending|pending hai kya|pending hain kya|status kya hai|status batao|status dikhao)\b/i,
  ];

  // 3. POLICY / GENERAL COMPANY RULE INDICATORS
  const policyPatterns = [
    /\b(policy|policies|guidelines|company rules|company rule|company norms|eligibility|eligible|entitlement|benefits|procedure|process|criteria|conditions|terms and conditions|allowed|permitted|maximum limit|minimum limit|how does it work|what are the rules)\b/i,
    /\b(leave policy|maternity leave|paternity leave|parental leave|casual leave policy|sick leave policy|earned leave policy|leave carry forward|leave encashment|leave entitlement|leave eligibility)\b/i,
    /\b(tardiness|late coming policy|late arrival policy|punctuality policy|grace period|late mark rules)\b/i,
    /\b(hybrid work policy|remote work policy|wfh policy|work from home policy|work from office policy|office attendance guidelines)\b/i,
    /\b(salary advance policy|advance salary policy|compensation policy|salary structure|compensation components|ctc structure|reimbursement policy|expense claim policy)\b/i,
    /\b(bench policy|bench period policy|bench rules|bench guidelines)\b/i,
    /\b(exit policy|separation policy|resignation policy|notice period policy|notice period rules|notice buyout policy|notice period buyout|fnf policy|full and final policy|relieving policy)\b/i,
    /\b(posh policy|sexual harassment policy|workplace harassment policy|complaint procedure|internal complaints committee|icc policy)\b/i,
    /\b(mediclaim policy|gmc policy|medical insurance policy|health insurance policy|hospitalization coverage|medical benefits|insurance coverage)\b/i,
    /\b(certification reimbursement|course reimbursement|exam reimbursement|training reimbursement|professional certification policy)\b/i,
    /\b(nps policy|nps benefits|nps enrollment|pension benefits|pension scheme|retirement benefits|pran registration)\b/i,
    /\b(pf policy|epf policy|provident fund rules|uan registration|pf contribution|pf revision|payroll processing policy|salary processing policy)\b/i,
    /\b(relocation policy|relocation reimbursement|moving allowance|relocation benefits|relocation expenses)\b/i,
    /\b(cab policy|transport policy|transportation policy|cab eligibility|night cab policy|cab facility rules)\b/i,
    /\b(kitni leave milti|kitni chutti milti|kitne din ki chutti|leave kitne din|leave ka rule|chutti ka rule|chutti ke niyam|maternity kitni|paternity kitni)\b/i,
    /\b(kaise apply kar sakte|apply kaise kare|kya process hai|kya rules hain|kya benefits hain|kitna reimbursement milega|kitna claim kar sakte|maximum kitna|minimum kitna|allowed hai kya|mil sakta hai kya)\b/i,
  ];

  // 4. EMPLOYEE-SPECIFIC CONTEXT INDICATORS
  const employeeRecordPatterns = [
    /\b(employee|employee code|emp id|empid|staff member|team member|manager|reportee|subordinate)\b.{0,45}\b(leave|attendance|balance|shift|salary|notice|roster|punch|timesheet|request|application|status|present|absent|wfh)\b/i,
    /\b(leave|attendance|balance|shift|salary|notice|roster|punch|timesheet|request|application|status|present|absent|wfh)\b.{0,45}\b(employee|employee code|emp id|empid|staff member|team member|manager|reportee|subordinate)\b/i,
    /\b(naman|rahul|rohit|amit|ankit|priya|neha|pooja|simran|deepak)\b.{0,45}\b(leave|attendance|balance|shift|salary|notice|roster|punch|timesheet|wfh|present|absent|pending)\b/i,
    /\b(leave|attendance|balance|shift|salary|notice|roster|punch|timesheet|wfh|present|absent|pending)\b.{0,45}\b(naman|rahul|rohit|amit|ankit|priya|neha|pooja|simran|deepak)\b/i,
  ];

  if (matches(dbActionPatterns) || matches(employeeRecordPatterns)) {
    return "db_qa";
  }

  if (matches(policyPatterns)) {
    return "policy_qa";
  }

  // 5. AMBIGUOUS TERMS
  const ambiguousPatterns = {
    leave: /\b(leave|leaves|chutti|chhutti)\b/i,
    wfh: /\b(wfh|work from home|remote work)\b/i,
    shift: /\b(shift|night shift|day shift)\b/i,
    salary: /\b(salary|pay|ctc|compensation)\b/i,
    notice: /\b(notice|notice period|buyout|buy out)\b/i,
  };

  const hasAmbiguousTerm = Object.values(ambiguousPatterns).some((pattern) =>
    pattern.test(text)
  );
  const hasGeneralQuestion =
    /\b(what is|what are|explain|tell me about|how does|how many days are allowed|kitne din allowed|kya hota hai|kya hai|rules|policy|eligibility|benefits|process|procedure|maximum|minimum|limit)\b/i.test(
      text
    );
  const hasLiveQuestion =
    /\b(who|whose|which employee|which team|kiski|kisne|kaun|kon|pending|balance|present|absent|punch|approve|reject|status|assigned|today|yesterday|tomorrow|currently|aaj|kal|parso|abhi|meri|mere|my team|my employee|is|was|did|does|has|have|on leave|on wfh)\b/i.test(
      text
    );

  if (hasAmbiguousTerm && hasLiveQuestion) return "db_qa";
  if (hasAmbiguousTerm && hasGeneralQuestion) return "policy_qa";
  if (hasAmbiguousTerm) return "db_qa";

  return "out_of_scope";
}

function formatRecentHistory(history = [], maxTurns = 8) {
  if (!Array.isArray(history) || history.length === 0) return "";
  return history
    .slice(-maxTurns)
    .map((h) => {
      const speaker = h.role === "assistant" ? "Assistant" : "User";
      const content = typeof h.content === "string" ? h.content : JSON.stringify(h.content);
      return `${speaker}: ${content}`;
    })
    .join("\n");
}

export default class WorkflowManager {
  constructor(llmClient = null, dbQueryFn = null, embeddingsClient = null, vectorIndex = null) {
    this.llm = llmClient;
    this.workflows = {
      team_creation: new TeamCreationWorkflow(llmClient),
      db_qa: new DbQaWorkflow(llmClient, dbQueryFn),
      policy_qa: new PolicyQaWorkflow(llmClient, embeddingsClient, vectorIndex),
    };
  }

  async getLLM() {
    if (!this.llm) {
      const { default: GroqClient } = await import("../../llm/groqClient.js");
      this.llm = new GroqClient();
    }
    return this.llm;
  }

  /**
   * Rewrite follow-up questions using recent session history so both policy_qa and db_qa
   * maintain multi-turn context seamlessly.
   */
  async contextualizeQuery(message = "", history = []) {
    const trimmed = String(message || "").trim();
    if (!trimmed || !Array.isArray(history) || history.length === 0) {
      return trimmed;
    }

    // Only call LLM to rewrite if the message looks like a follow-up or lacks a clear subject
    const looksLikeFollowUp =
      trimmed.split(/\s+/).length <= 5 ||
      /\b(usme|uska|uski|uske|iska|iski|iske|unke|unka|inhone|unhone|wo|woh|ye|yeh|aur|phir|fir|also|that|this|it|its|he|she|his|her|him|they|their|them|same|more|buyout|what about|how about)\b/i.test(
        trimmed
      );
    if (!looksLikeFollowUp) {
      return trimmed;
    }

    const historyText = formatRecentHistory(history, 8);
    if (!historyText) return trimmed;

    const prompt = CONTEXTUALIZE_QUERY_PROMPT
      .replace("{{historyText}}", historyText)
      .replace("{{message}}", trimmed);

    try {
      const llm = await this.getLLM();
      const res = await llm.generate(prompt, { temperature: 0, max_tokens: 200 });
      if (res?.success && res?.text?.trim()) {
        return res.text.trim().replace(/^["']|["']$/g, "");
      }
    } catch {
      // Fall back to original message
    }

    return trimmed;
  }

  /**
   * Detect workflow intent using Groq LLM (with keyword fallback if LLM fails).
   */
  async detectWorkflow(message = "") {
    const lower = message.trim().toLowerCase();
    if (/^(hi|hello|hey|namaste|good morning|good afternoon|good evening|thanks|thank you|bye)[!. ]*$/i.test(lower)) {
      return "greeting";
    }

    // Fast deterministic routing first to save LLM tokens & avoid rate limits
    const fastIntent = fallbackDetectWorkflow(lower);
    if (fastIntent !== "out_of_scope") {
      return fastIntent;
    }

    const prompt = DETECT_WORKFLOW_PROMPT.replace("{{question}}", message);

    try {
      const llm = await this.getLLM();
      const res = await llm.generate(prompt, { temperature: 0, max_tokens: 64 });
      if (res?.success && res.text) {
        const text = res.text.trim().toLowerCase();
        if (text.includes("team_creation")) return "team_creation";
        if (text.includes("policy_qa")) return "policy_qa";
        if (text.includes("db_qa")) return "db_qa";
        if (text.includes("greeting")) return "greeting";
        if (text.includes("out_of_scope")) return "out_of_scope";
      } else if (res?.error) {
        console.warn("[WorkflowManager] detectWorkflow LLM error:", res.error);
      }
    } catch (err) {
      console.warn("[WorkflowManager] detectWorkflow LLM exception:", err?.message || err);
    }

    return "out_of_scope";
  }

  /**
   * Initialize a chat session when the user opens/clicks the chatbot.
   * Stores logged-in employee info & auth token for the conversation.
   */
  initSession({ user = null, token = null } = {}) {
    const session = sessionStore.create({ user, token });
    const displayName = user?.name ? ` ${user.name}` : "";

    return {
      success: true,
      sessionId: session.sessionId,
      workflow: null,
      step: null,
      user: session.user,
      message: `Hello${displayName}! I'm Taurus AI. How can I help you today?`,
      options: [],
      pendingApiAction: null,
      completed: false,
    };
  }

  /**
   * Process an incoming chat turn.
   */
  async processTurn({
    sessionId = null,
    message = "",
    workflow = null,
    actionResult = null,
    user = null,
    token = null,
  } = {}) {
    const session = sessionStore.getOrCreate(sessionId);
    if (user) {
      session.user = session.user ? { ...session.user, ...user } : user;
    }
    if (token && !session.token) session.token = token;

    // Allow user to reset/cancel an active flow
    const normalized = (message || "").trim().toLowerCase();
    if (normalized === "cancel" || normalized === "reset" || normalized === "start over") {
      session.workflow = null;
      session.step = null;
      session.subStep = null;
      session.state = {};
      sessionStore.save(session);
      return {
        success: true,
        sessionId: session.sessionId,
        workflow: null,
        step: null,
        message: "Workflow cancelled. How can I help you next?",
        options: [{ label: "Create a New Team", value: "Create a new team" }],
        pendingApiAction: null,
        completed: false,
      };
    }

    let effectiveMessage = message;

    // Assign workflow if not yet active
    if (!session.workflow) {
      effectiveMessage = await this.contextualizeQuery(message, session.history);
      const detected = workflow || (await this.detectWorkflow(effectiveMessage));
      if (!this.workflows[detected]) {
        sessionStore.save(session);
        const displayName = session.user?.name ? ` ${session.user.name}` : "";
        const isOutOfScope = detected === "out_of_scope";
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: null,
          step: isOutOfScope ? "blocked" : null,
          blocked: isOutOfScope,
          message: isOutOfScope
            ? "Please ask questions related to your team, attendance, leaves, timesheets, or company HR policies."
            : `Hello${displayName}! I'm Taurus AI. How can I help you today?`,
          options: [],
          pendingApiAction: null,
          completed: false,
        };
      }
      session.workflow = detected;
    }

    const handler = this.workflows[session.workflow];
    const response = await handler.handleTurn(session, { message: effectiveMessage, actionResult });

    // Single-turn Q&A workflows reset workflow key so user can switch seamlessly
    // between DB Q&A, Policy Q&A, and Team Creation while keeping session.history
    if (session.workflow === "db_qa" || session.workflow === "policy_qa") {
      session.workflow = null;
      session.step = null;
      session.subStep = null;
    }

    session.history.push({
      role: actionResult ? "action_result" : "user",
      content: actionResult || message,
      at: Date.now(),
    });
    session.history.push({
      role: "assistant",
      content: response.message,
      step: response.step,
      at: Date.now(),
    });

    sessionStore.save(session);
    return response;
  }

  getSession(sessionId) {
    return sessionStore.get(sessionId);
  }

  deleteSession(sessionId) {
    return sessionStore.delete(sessionId);
  }
}
