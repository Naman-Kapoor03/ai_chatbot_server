
// src/ai/workflows/workflowManager.js
import sessionStore from "./sessionStore.js";
import TeamCreationWorkflow from "./teamCreationWorkflow.js";
import DbQaWorkflow from "./dbQaWorkflow.js";
import PolicyQaWorkflow from "./policyQaWorkflow.js";


const CONTEXTUALIZE_QUERY_PROMPT = `
You are the Conversation Context Resolver for Taurus AI (GlobalXperts HRMS).
Rewrite the latest user message into one clear, standalone question using ONLY the actual Conversation History below when needed.
NEVER answer the question. NEVER invent employees, teams, dates, or topics not present in Conversation History or Latest User Message.

Conversation History:
{{historyText}}

Latest User Message:
{{message}}

==================================================
RULES:
1. If Latest User Message is already self-contained, return it unchanged.
2. If Latest User Message is a short follow-up or clarification reply (e.g. "yesterday", "yes general details", "what about her?", "same for Rahul", "November"), resolve pronouns/missing parts ONLY from the actual preceding turns in Conversation History.
3. Preserve the user's exact employee/team/date/domain if not changed; replace only what the user explicitly changed.
4. Keep DB Q&A context separate from Policy Q&A context — do not force an unrelated prior topic onto a new question.
5. Output ONLY the single rewritten standalone question as plain text (no JSON, no markdown, no labels, no explanations).
`;



const DETECT_WORKFLOW_PROMPT = `
You are the Workflow Intent Classifier for Taurus AI (GlobalXperts HRMS).
Classify the user's standalone question into EXACTLY ONE of these five workflow keys:

1. team_creation — User explicitly wants to create/setup a new team.
2. policy_qa — Questions about company HR rules, leave/WFH/attendance/appraisal/POSH policies, benefits, notice period, or how a policy works.
3. db_qa — Questions about live employee/team data: attendance, punch logs, late/early, break/working hours, leave balances, leave/WFH/comp-off/regularization requests, timesheets, shifts, rosters, team hierarchy, employee directory/details, or projects (including mutation attempts on DB data).
4. greeting — Simple greeting without an HR request (hi, hello, thanks, bye).
5. out_of_scope — Unrelated to HR, company policies, or workforce data.

RULES:
- Creating a new team -> team_creation; viewing/analyzing an existing team -> db_qa.
- Policy rules/eligibility -> policy_qa; live employee/team records/counts -> db_qa.
- Return ONLY one exact key (team_creation, policy_qa, db_qa, greeting, or out_of_scope). No JSON, no markdown, no explanation.

USER QUESTION:
{{question}}
`;


function fallbackDetectWorkflow(lower) {
  if (typeof lower !== "string" || !lower.trim()) {
    return "out_of_scope";
  }

  const text = lower.trim().toLowerCase().replace(/\s+/g, " ");

  const matches = (patterns) =>
    patterns.some((pattern) => pattern.test(text));

  // ==================================================
  // 1. TEAM CREATION
  // ==================================================

  const teamCreationPatterns = [
    /\b(create|make|start|setup|set up|build|add|new)\b.{0,35}\b(team|teams)\b/i,
    /\b(team|teams)\b.{0,35}\b(create|creation|setup|set up|build|add|banana|banao|banani|banani hai|bana do|create karna)\b/i,
    /\b(nayi|naya|new)\s+team\b/i,
    /\bteam\s+(banani|banana|banao|bana do|create|setup|set up|configure)\b/i,
    /\b(team creation|team setup|create team|new team)\b/i,
    /\bteam\s+(create|creation)\s+(karni|karna|karo|karein)\b/i,
  ];

  if (matches(teamCreationPatterns)) {
    return "team_creation";
  }

  // ==================================================
  // 2. DB_QA: LIVE DATABASE / EMPLOYEE RECORD INDICATORS
  // ==================================================

  const dbActionPatterns = [

    // --------------------------------------------------
    // A. Pending requests and recorded statuses
    // --------------------------------------------------

    /\b(pending|awaiting approval|awaiting response|not approved|approval pending)\b.{0,45}\b(leave|leaves|chutti|wfh|work from home|comp.?off|timesheet|request|application|regularization|shift swap|exception|approval|record)\b/i,

    /\b(leave|leaves|chutti|wfh|comp.?off|timesheet|request|application|regularization|shift swap|exception)\b.{0,45}\b(pending|awaiting approval|awaiting response|not approved|approval pending)\b/i,

    /\b(show|list|fetch|get|find|check|display|count|who|whose|kiski|kisne|kaun|kon)\b.{0,50}\b(pending requests?|pending applications?|pending leaves?|pending timesheets?|pending wfh|pending comp.?off|pending approvals?|pending exceptions?|pending shift swaps?)\b/i,

    /\b(approved|rejected|cancelled|submitted)\b.{0,35}\b(leave applications?|wfh requests?|wfh applications?|comp.?off requests?|regularization requests?|shift swap requests?|timesheets?)\b/i,

    // --------------------------------------------------
    // B. Mutation / HRMS operation requests
    // --------------------------------------------------

    /\b(approve|reject|deny|cancel|cancelled|withdraw|submit|regularize|resolve|update|modify|edit|delete|remove|assign|unassign)\b.{0,55}\b(leave|leaves|chutti|wfh|work from home|comp.?off|timesheet|shift|roster|attendance|request|application|employee|team|project|allocation)\b/i,

    /\b(apply|submit|raise|create)\b.{0,35}\b(my|my own|meri|apni)?\s*(leave request|leave application|leave|chutti|wfh request|wfh application|comp.?off request|regularization request|timesheet)\b/i,

    /\b(meri|apni|my)\s+(leave|chutti|wfh|comp.?off|timesheet|attendance)\s+(apply|submit|create|raise|update)\b/i,

    /\b(leave|chutti|wfh|comp.?off|timesheet|attendance)\s+(apply|submit|create|raise|update)\s+(karni hai|karna hai|kar do|kardo|kr do|krdo)\b/i,

    /\b(kar do|kardo|kr do|krdo|approve kar do|reject kar do|submit kar do|regularize kar do)\b/i,

    // --------------------------------------------------
    // C. Leave balances and leave records
    // --------------------------------------------------

    /\b(leave balance|remaining leaves?|available leaves?|balance leaves?|leave history|leave records?|leave applications?|leave details|leave status)\b/i,

    /\b(kitni chutti bachi|kitne chutti bachi|kitni leaves bachi|leave kitni bachi|leave balance kitna|kitne din bache hain)\b/i,

    /\b(kitni leaves|kitne leaves|kitni chutti|kitne din ki leave)\b.{0,35}\b(bachi|bache|remaining|used|li hai|li thi|available|balance)\b/i,

    /\b(on leave|taking leave|took leave|applied for leave|leave on|absent on|chutti par|chutti pe)\b/i,

    /\b(leave application status|leave approval status|leave request status|leave history|leave transactions)\b/i,

    // --------------------------------------------------
    // D. Attendance and punch records
    // --------------------------------------------------

    /\b(punch|punch in|punch out|punching|clock in|clock out|check in|check out|in time|out time|login time|logout time|first punch|last punch|attendance log|attendance logs|punch record|punch history)\b/i,

    /\b(attendance history|attendance records?|attendance details|attendance status|daily attendance|monthly attendance|attendance summary)\b/i,

    /\b(office mein hai kya|office me hai kya|office mein hai|office me hai|office mein present|office me present|present hai|absent hai|currently present|currently absent|in office|outside office|working today)\b/i,

    /\b(who is present|who is absent|who came to office|who has not punched|who did not punch|which employees are absent|which employees are present)\b/i,

    /\b(kaun present|kaun absent|aaj ka attendance|aaj kon office aaya|kisne punch kiya|kisne punch nahi kiya|kon late aaya)\b/i,

    // --------------------------------------------------
    // E. Attendance regularization and exceptions
    // --------------------------------------------------

    /\b(regularization|regularisation|attendance correction|missed punch|missing punch|punch correction|regularization request|regularisation request)\b/i,

    /\b(punch bhool|punch nahi kiya|punch miss|attendance regularize|attendance exception|attendance exceptions?|early checkout|early check.?out|short hours|missed checkout|late punch record)\b/i,

    /\b(attendance exception log|exception history|exception status|resolved exceptions?|manager exception actions)\b/i,

    // --------------------------------------------------
    // F. WFH and remote work records
    // --------------------------------------------------

    /\b(wfh request|wfh application|wfh history|wfh details|wfh status|work from home request|work from home application|remote work records?)\b/i,

    /\b(ghar se kaam kar raha|ghar se kaam kar rahi|who is on wfh|wfh pe hai|wfh par hai|kaun work from home kar raha|kaun ghar se kaam kar raha)\b/i,

    /\b(who is working remotely|who is working from home|working from home today|employees on wfh|wfh employees today)\b/i,

    // --------------------------------------------------
    // G. Timesheets and work-hour records
    // --------------------------------------------------

    /\b(timesheet|timesheets|work hours|working hours|hours logged|hours submitted|timesheet status|timesheet details|timesheet history|daily work entries)\b/i,

    /\b(timesheet reminder|timesheet reminders|reminder acknowledgment|reminder acknowledgments|reminder logs|reminder sent|timesheet reminder history)\b/i,

    /\b(kisne timesheet nahi bhari|kiski timesheet pending|timesheet submit nahi hui|timesheet kisne submit ki|kitne hours dale|hours worked)\b/i,

    // --------------------------------------------------
    // H. Comp-off records
    // --------------------------------------------------

    /\b(comp.?off application|comp.?off balance|comp.?off details|comp.?off history|compensatory off request|compensatory leave records?)\b/i,

    /\b(extra working day|extra day off|worked on holiday|worked on week.?off|comp.?off credited|comp.?off days granted)\b/i,

    // --------------------------------------------------
    // I. Shift and roster records
    // --------------------------------------------------

    /\b(roster details|roster schedule|team roster|employee roster|weekly roster|duty schedule|team schedule|weekly schedule|employee schedule)\b/i,

    /\b(shift assigned|assigned shift|shift timing|shift timings|shift start|shift end|shift history|previous shifts?|past shifts?)\b/i,

    /\b(shift swap|shift exchange|swap request|shift change request|shift swap history|swap pending)\b/i,

    /\b(week off|weekly off|duty timing|next week roster|last week roster|team duty|team ki shift|team ka roster)\b/i,

    /\b(kiski night shift|meri shift|my shift|rahul ki shift|employee shift assignment)\b/i,

    // --------------------------------------------------
    // J. Team hierarchy and reporting relationships
    // --------------------------------------------------

    /\b(team attendance|team members|my team|meri team|team ke employees|team ke log|team mein kaun|team me kaun|employees under me|my direct reports|reporting employees)\b/i,

    /\b(who reports to|who report to|direct reports|reporting manager|primary manager|default manager|team hierarchy|team levels?|team level|l0|l1|l2|timesheet approver)\b/i,

    /\b(how many employees report to me|how many people report to me|mere under kitne employees|mere under kitne log|meri team mein kitne employees)\b/i,

    /\b(which teams does .* manage|teams managed by|managed teams|team allocation|employee team allocation|team membership)\b/i,

    // --------------------------------------------------
    // K. Employee master and profile records
    // --------------------------------------------------

    /\b(employee record|employee details|employee information|employee profile|employee status|employee directory|employee code|emp id|empid|joining date|date of joining|last working day|resignation date|relieving date|probation end date|confirmation date)\b/i,

    /\b(staff details|staff profile|employee master|employee information|employee list|active employees|inactive employees|employee records)\b/i,

    // --------------------------------------------------
    // L. Employee-specific status questions
    // --------------------------------------------------

    /\b(is|was|did|has|does)\s+[a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,3}\s+(on leave|on wfh|in office|present|absent|late|working|allocated|assigned|punched in|punched out)\b/i,

    /\b(show|find|get|check|display|fetch)\s+[a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,3}\s+(attendance|leave balance|leave history|timesheet|shift|roster|punch|profile|details|employee code|project allocation)\b/i,

    // --------------------------------------------------
    // M. Projects and project allocations
    // --------------------------------------------------

    /\b(project allocation|project allocations|employee project allocation|team project allocation|allocated project|allocation percentage|allocation %)\b/i,

    /\b(which project|which projects|kaunse project|kis project|kis project pe|project pe allocated|project par allocated|projects assigned)\b/i,

    /\b(project details|project status|project code|project list|active projects|ongoing projects|client projects|project start date|project end date)\b/i,

    /\b(employees allocated to|employees working on|team allocated to|project assigned to|project allocation details)\b/i,

    // --------------------------------------------------
    // N. Organization structure and departments
    // --------------------------------------------------

    /\b(business unit|business units|departments|department details|department list|office locations|branch locations|organization structure|organizational structure)\b/i,

    /\b(clients list|client details|teams client|company locations|location details|location list|which department|which business unit)\b/i,

    // --------------------------------------------------
    // O. Company Directory: approved work contact lookup
    // --------------------------------------------------

    /\b(email|email id|email address|official email|work email|company email|mail id|official mail)\b.{0,45}\b(employee|staff|manager|member|person|name|code|rahul|naman|priya|employee details|team)\b/i,

    /\b(employee|staff|manager|member|person|rahul|naman|priya|employee details|team)\b.{0,45}\b(email|email id|email address|official email|work email|company email|mail id)\b/i,

    /\b(phone number|mobile number|contact number|official number|work phone|work mobile|office contact|contact details)\b/i,

    /\b(break|breaks|break hours?|break time|effective hours?|effective office hours?|gross hours?|outside hours?|outside minutes)\b/i,

    /\b(ka email|ka email id|kiska email|kis employee ka email|ka number|ka phone|ka mobile|official contact)\b/i,

    // --------------------------------------------------
    // P. Pending overall HRMS requests
    // --------------------------------------------------

    /\b(all pending|everything pending|overall pending|pending actions|all pending approvals|pending approvals across)\b/i,

    /\b(kiski kya pending hai|sabki pending requests|meri team mein kya pending hai|my team's pending requests)\b/i,

    // --------------------------------------------------
    // Q. Employee resignation and exit records
    // --------------------------------------------------

    /\b(last working day|resignation date|relieving date|employees serving notice|employee separation status|resignation status|exit status|employee exit records)\b/i,

    /\b(kab resign kiya|resign kab kiya|kab relieve hoga|last working date|notice period mein kaun hai)\b/i,
  ];

  // ==================================================
  // 3. POLICY / GENERAL COMPANY RULE INDICATORS
  // KEEPING EXISTING POLICY PATTERNS UNCHANGED
  // ==================================================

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

  // ==================================================
  // 4. EMPLOYEE-SPECIFIC CONTEXT INDICATORS
  // ==================================================

  const employeeRecordPatterns = [

    /\b(employee|employee code|emp id|empid|staff member|manager|reportee|subordinate)\b.{0,45}\b(record|details|profile|status|balance|history|attendance|punch|timesheet|shift|roster|application|request|present|absent|assigned|joining date|last working day)\b/i,

    /\b(record|details|profile|status|balance|history|attendance|punch|timesheet|shift|roster|application|request|present|absent|assigned|joining date|last working day)\b.{0,45}\b(employee|employee code|emp id|empid|staff member|manager|reportee|subordinate)\b/i,

    /\b(?:is|was|did|does|has|have|show|find|check|get|tell me about)\s+[a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,3}\s+(?:on leave|on wfh|in office|present|absent|late|working today|punched in|punched out|leave balance|attendance|timesheet|shift|roster|project allocation)\b/i,

    /\b(?:show|find|get|check|display|fetch)\s+[a-z][a-z'-]*(?:\s+[a-z][a-z'-]*){0,3}\s+(?:details|profile|employee code|official email|work email|contact number)\b/i,
  ];

  // ==================================================
  // 5. HIGH-CONFIDENCE DB ROUTING
  // ==================================================

  // DB indicators take priority over general policy terms
  // only when the actual query clearly requests live records.

  if (
    matches(dbActionPatterns) ||
    matches(employeeRecordPatterns)
  ) {
    return "db_qa";
  }

  // ==================================================
  // 6. POLICY ROUTING
  // ==================================================

  if (matches(policyPatterns)) {
    return "policy_qa";
  }

  // ==================================================
  // 7. AMBIGUOUS TERMS
  // ==================================================

  const ambiguousPatterns = {
    leave: /\b(leave|leaves|chutti|chhutti)\b/i,

    wfh: /\b(wfh|work from home|remote work)\b/i,

    shift: /\b(shift|night shift|day shift)\b/i,

    salary: /\b(salary|pay|ctc|compensation)\b/i,

    notice: /\b(notice|notice period|buyout|buy out)\b/i,
  };

  const hasAmbiguousTerm = Object.values(ambiguousPatterns).some(
    (pattern) => pattern.test(text)
  );

  const hasGeneralQuestion =
    /\b(what is|what are|explain|tell me about|how does|how many days are allowed|kitne din allowed|kya hota hai|kya hai|rules|policy|eligibility|benefits|process|procedure|maximum|minimum|limit|entitlement|permitted)\b/i.test(
      text
    );

  const hasLiveQuestion =
    /\b(who|whose|which employee|which team|kiski|kisne|kaun|kon|pending|balance|present|absent|punch|approved|rejected|assigned|today|yesterday|tomorrow|currently|aaj|kal|parso|abhi|meri|mere|my team|my employee|on leave|on wfh|history|application|record|details|status)\b/i.test(
      text
    );

  if (hasAmbiguousTerm && hasLiveQuestion) {
    return "db_qa";
  }

  if (hasAmbiguousTerm && hasGeneralQuestion) {
    return "policy_qa";
  }

  // Route ambiguous pronoun/work queries (e.g. "does she follow this pattern", "check his status")
  // to db_qa so Stage 1 can either predict the semantic intent or ask clarifying follow-up questions.
  if (
    /\b(she|he|her|his|him|they|their|pattern|schedule|status|details|record|records|report|hours|time|working|late|early|absent|present|kuch check|dekhna|batao|dikhao)\b/i.test(
      text
    )
  ) {
    return "db_qa";
  }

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
  constructor(
    llmClient = null,
    dbQueryFn = null,
    embeddingsClient = null,
    vectorIndex = null,
    dbQaOptions = {}
  ) {
    this.llm = llmClient;
    this.workflows = {
      team_creation: new TeamCreationWorkflow(llmClient),
      db_qa: new DbQaWorkflow(llmClient, dbQueryFn, dbQaOptions),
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
  async contextualizeQuery(message = "", history = [], { forceRewrite = false, context = null } = {}) {
    const trimmed = String(message || "").trim();
    if (!trimmed || !Array.isArray(history) || history.length === 0) {
      return trimmed;
    }

    // Only call LLM to rewrite if in clarification mode, short message, or contains follow-up references
    const looksLikeFollowUp =
      forceRewrite ||
      trimmed.split(/\s+/).length <= 5 ||
      /\b(usme|uska|uski|uske|iska|iski|iske|unke|unka|inhone|unhone|wo|woh|ye|yeh|aur|phir|fir|also|that|this|it|its|he|she|his|her|him|they|their|them|same|more|buyout|what about|how about)\b/i.test(
        trimmed
      );
    if (!looksLikeFollowUp) {
      return trimmed;
    }

    let historyText = formatRecentHistory(history, 4);
    if (!historyText) return trimmed;

    if (context?.lastQuestion || context?.lastWorkflow) {
      historyText = `[Active Context -> Workflow: ${context.lastWorkflow || "unknown"} | Last Topic: ${context.lastQuestion || "N/A"}]\n${historyText}`;
    }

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
  initSession({ user = null, token = null, scope = null } = {}) {
    const session = sessionStore.create({ user, token, scope, scopeInvalidated: false });
    const displayName = user?.name ? ` ${user.name}` : "";

    return {
      success: true,
      sessionId: session.sessionId,
      workflow: null,
      step: null,
      user: session.user,
      scopeVersion: session.scope?.scopeVersion || null,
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
    scope = null,
  } = {}) {
    const session = sessionStore.getOrCreate(sessionId);
    if (user) {
      session.user = session.user ? { ...session.user, ...user } : user;
    }
    if (token && !session.token) session.token = token;
    if (scope) {
      session.scope = scope;
      session.scopeInvalidated = false;
    }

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

    // Handle pending navigation confirmation (e.g. Planning & Approval page after pending_leaves)
    if (!session.workflow && session.state?.pendingNavigation) {
      const pendingNav = session.state.pendingNavigation;
      delete session.state.pendingNavigation;

      const trimmed = (message || "").trim();
      if (/^(yes|yeah|yep|yup|haan|ha|han|ok|okay|sure|take me|go|open|chalo|le chalo|bilkul)[!.\s]*$/i.test(trimmed)) {
        session.history.push({ role: "user", content: message, at: Date.now() });
        const navMsg = `Taking you to the ${pendingNav.label} page...`;
        session.history.push({ role: "assistant", content: navMsg, step: "navigate", at: Date.now() });
        sessionStore.save(session);
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: "navigation",
          step: "navigate",
          message: navMsg,
          navigateTo: pendingNav.route,
          pendingApiAction: {
            action: "NAVIGATE",
            route: pendingNav.route,
          },
          options: [],
          completed: true,
        };
      }

      if (/^(no|nah|nope|nahi|nhi|na|skip)[!.\s]*$/i.test(trimmed)) {
        session.history.push({ role: "user", content: message, at: Date.now() });
        const noMsg = "Okay! Let me know if you have any other questions.";
        session.history.push({ role: "assistant", content: noMsg, step: "answered", at: Date.now() });
        sessionStore.save(session);
        return {
          success: true,
          sessionId: session.sessionId,
          workflow: null,
          step: "answered",
          message: noMsg,
          options: [],
          pendingApiAction: null,
          completed: true,
        };
      }
      // Otherwise user asked a new question — fall through and answer it normally
    }

    let effectiveMessage = message;

    // Assign workflow if not yet active
    if (!session.workflow) {
      const pendingClarification = session.state?.pendingClarification?.pending
        ? session.state.pendingClarification
        : null;
      const pendingMultiQuery = session.state?.pendingMultiQuery?.pending
        ? session.state.pendingMultiQuery
        : null;
      const inClarification =
        Boolean(pendingClarification) ||
        Boolean(pendingMultiQuery) ||
        Number(session.state?.clarificationCount || 0) > 0;
      effectiveMessage = await this.contextualizeQuery(message, session.history, {
        forceRewrite: inClarification,
        context: {
          ...(session.context || {}),
          pendingClarification,
          pendingMultiQuery,
        },
      });
      let detected = workflow || (await this.detectWorkflow(effectiveMessage));

      // If DB Q&A is awaiting clarification and user replied with a short fragment
      // (e.g. "yesterday", "1 Dec to 15 Dec", "Rahul") that detectWorkflow couldn't classify alone,
      // keep it in db_qa unless it looks like an unrelated off-topic question.
      if ((pendingClarification || pendingMultiQuery) && detected === "out_of_scope") {
        const rawTrimmed = String(message || "").trim();
        const looksUnrelatedQuestion =
          /\b(weather|joke|movie|cricket|football|news|song|recipe|capital of)\b/i.test(rawTrimmed) ||
          (rawTrimmed.includes("?") && rawTrimmed.split(/\s+/).length >= 4);
        if (looksUnrelatedQuestion) {
          delete session.state.pendingClarification;
          delete session.state.pendingMultiQuery;
        } else {
          detected = "db_qa";
        }
      }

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

    const executedWorkflow = session.workflow;
    const handler = this.workflows[executedWorkflow];
    const response = await handler.handleTurn(session, {
      message: effectiveMessage,
      rawMessage: message,
      contextualizedMessage: effectiveMessage,
      actionResult,
    });

    // Single-turn Q&A workflows reset workflow key so user can switch seamlessly
    // between DB Q&A, Policy Q&A, and Team Creation while keeping session.history + session.context
    if (session.workflow === "db_qa" || session.workflow === "policy_qa") {
      if (response?.step !== "clarifying") {
        session.context = {
          lastWorkflow: session.workflow,
          lastQuestion: effectiveMessage,
          lastSources: response?.sources || [],
          updatedAt: Date.now(),
        };
      }
      session.workflow = null;
      session.step = null;
      session.subStep = null;
    }

    session.history.push({
      role: actionResult ? "action_result" : "user",
      content: actionResult || message,
      workflow: executedWorkflow,
      at: Date.now(),
    });
    session.history.push({
      role: "assistant",
      content: response.message,
      step: response.step,
      workflow: executedWorkflow,
      at: Date.now(),
    });
    if (session.history.length > 40) {
      session.history = session.history.slice(-40);
    }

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
