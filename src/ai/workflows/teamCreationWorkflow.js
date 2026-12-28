// src/ai/workflows/teamCreationWorkflow.js

const SHIFT_FIELDS = [
  { key: "name", label: "Shift Name", prompt: "Enter shift name (e.g., Night Shift):" },
  { key: "startTime", label: "Start Time", prompt: "Enter start time (e.g., 10:00 PM):" },
  { key: "dailyWorkHours", label: "Daily Work Hours", prompt: "Enter daily work hours (e.g., 9 Hours):" },
  { key: "firstWorkingDay", label: "First Working Day", prompt: "Enter first working day of week (e.g., Monday):" },
  { key: "totalWorkingDays", label: "Total Working Days", prompt: "Enter total working days (e.g., 5 Days):" },
];

const ENTITY_CONFIG = {
  department: {
    label: "Department",
    optional: false,
    fetchAction: "FETCH_DEPARTMENTS",
    createAction: "CREATE_DEPARTMENT",
    selectValue: "select_department",
    createValue: "create_department",
    askPrompt: "Now, which department does this team belong to?",
    createPrompt: "Great! What would you like to name the new department?",
    nextStep: "shift",
  },
  client: {
    label: "Client",
    optional: true,
    fetchAction: "FETCH_CLIENTS",
    createAction: "CREATE_CLIENT",
    selectValue: "select_client",
    createValue: "create_client",
    skipValue: "skip_client",
    askPrompt: "Would you like to assign a client to this team? (Optional)",
    createPrompt: "What is the name of the new client?",
    nextStep: "location",
  },
  location: {
    label: "Location",
    optional: true,
    fetchAction: "FETCH_LOCATIONS",
    createAction: "CREATE_LOCATION",
    selectValue: "select_location",
    createValue: "create_location",
    skipValue: "skip_location",
    askPrompt: "Would you like to set a location for this team? (Optional)",
    createPrompt: "What is the name of the new location?",
    nextStep: "create_team",
  },
};

function parseJsonSafe(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function normalizeChoice(message = "") {
  return message.trim().toLowerCase();
}

function matchItemFromList(items = [], message = "") {
  const q = normalizeChoice(message);
  if (!q || !Array.isArray(items)) return null;
  return (
    items.find((item) => {
      const id = String(item.id ?? item.empId ?? item._id ?? "").toLowerCase();
      const name = String(item.name ?? item.employeeName ?? item.label ?? "").toLowerCase();
      return (id && q === id) || (name && (q === name || name.includes(q)));
    }) || null
  );
}

function resolveSelfAsManager(session) {
  const u = session?.user;
  if (!u) return null;
  const id = u.emp_id ?? u.empId ?? u.id ?? u._id ?? null;
  if (!u.name) return null;
  return { id, name: u.name };
}

export default class TeamCreationWorkflow {
  constructor(llmClient = null) {
    this.llm = llmClient;
  }

  async getLLM() {
    if (!this.llm) {
      const { default: GroqClient } = await import("../../llm/groqClient.js");
      this.llm = new GroqClient();
    }
    return this.llm;
  }

  /**
   * Initialize a fresh state for team_creation.
   */
  initState() {
    return {
      teamName: null,
      levels: null,
      levelNames: [],
      manager: null,
      pendingManagerSearch: null,
      department: null,
      department: null,
      shift: null,
      client: null,
      location: null,
      shiftDraft: {
        name: null,
        startTime: null,
        dailyWorkHours: null,
        firstWorkingDay: null,
        totalWorkingDays: null,
      },
      editingShiftField: null,
      availableItems: [],
      awaitingAction: null,
    };
  }

  /**
   * Main entry point for each turn in the team creation workflow.
   */
  async handleTurn(session, { message = "", actionResult = null } = {}) {
    if (!session.state || !session.state.shiftDraft) {
      session.state = this.initState();
    }

    // 1. If the frontend is returning the result of a pendingApiAction
    if (actionResult) {
      return this.handleActionResult(session, actionResult);
    }

    // 2. First turn (step not set yet) -> extract initial details
    if (!session.step) {
      return this.handleInitialMessage(session, message);
    }

    // 3. Route based on current step
    switch (session.step) {
      case "collect_core":
        return this.handleCoreCollection(session, message);
      case "manager_select":
        return this.handleManagerSelection(session, message);
      case "department":
      case "client":
      case "location":
        return this.handleEntityStep(session, session.step, message);
      case "shift":
        return this.handleShiftStep(session, message);
      case "create_shift":
        return this.handleCreateShiftSubFlow(session, message);
      case "completed":
        return this.buildResponse(session, {
          message: `Team "${session.state.teamName}" is already created. Would you like to create another team?`,
          completed: true,
        });
      default:
        session.step = "collect_core";
        return this.handleCoreCollection(session, message);
    }
  }

  /**
   * Extract Team Name, Levels, Manager (and any optional hints) from the user's message.
   */
  async extractTeamDetails(message) {
    const prompt = `Extract team creation details from the user message.
Return ONLY valid JSON with these exact keys (use null if not mentioned):
{
  "teamName": string | null,
  "levels": number | null,
  "levelNames": string[] | null,
  "manager": string | null,
  "department": string | null,
  "location": string | null,
  "client": string | null
}

Rules:
- If the user says "keep me as manager" or "make me manager", set manager to "Current User".
- Convert word numbers like "two levels" to integer 2.
- Do not invent values not present in the message.

User message: "${message}"`;

    const llm = await this.getLLM();
    const res = await llm.generate(prompt, { temperature: 0, max_tokens: 1024 });
    const parsed = res?.success ? parseJsonSafe(res.text) : null;
    if (parsed) return parsed;

    // Lightweight regex fallback if LLM is unavailable
    const teamMatch = message.match(/team\s+["']([^"']+)["']/i);
    const levelMatch = message.match(/(\d+)\s+levels?/i);
    const managerMatch = message.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+as\s+(?:a\s+)?manager/i);
    return {
      teamName: teamMatch?.[1] || null,
      levels: levelMatch ? Number(levelMatch[1]) : null,
      manager: managerMatch?.[1] || null,
      department: null,
      location: null,
      client: null,
    };
  }

  /**
   * Extract one or more shift fields from natural language during the shift sub-flow.
   */
  async extractShiftDetails(message, expectedFieldKey = null) {
    const prompt = `Extract shift details from the user message.
Current expected field: ${expectedFieldKey || "any"}
Return ONLY valid JSON with these exact keys (use null if not mentioned):
{
  "name": string | null,
  "startTime": string | null,
  "dailyWorkHours": string | null,
  "firstWorkingDay": string | null,
  "totalWorkingDays": string | null
}

User message: "${message}"`;

    const llm = await this.getLLM();
    const res = await llm.generate(prompt, { temperature: 0, max_tokens: 1024 });
    const parsed = res?.success ? parseJsonSafe(res.text) : null;
    if (parsed && Object.values(parsed).some((v) => v !== null && v !== "")) {
      return parsed;
    }

    // Direct answer fallback for the currently prompted field
    if (expectedFieldKey && message.trim()) {
      return { [expectedFieldKey]: message.trim() };
    }
    return {};
  }

  applyExtractedCore(session, extracted) {
    const s = session.state;
    if (extracted.teamName) s.teamName = extracted.teamName;
    if (extracted.levels != null && !Number.isNaN(Number(extracted.levels))) {
      s.levels = Number(extracted.levels);
    }
    if (Array.isArray(extracted.levelNames) && extracted.levelNames.length > 0) {
      s.levelNames = extracted.levelNames
        .map((n) => String(n).trim())
        .filter(Boolean);
    }
    if (extracted.manager) {
      if (String(extracted.manager).toLowerCase() === "current user") {
        const selfMgr = resolveSelfAsManager(session);
        if (selfMgr) {
          s.manager = selfMgr;
          s.pendingManagerSearch = null;
        } else {
          s.pendingManagerSearch = "";
        }
      } else {
        s.pendingManagerSearch = String(extracted.manager).trim();
      }
    }
    if (extracted.department) s.department = { name: extracted.department };
    if (extracted.client) s.client = { name: extracted.client };
    if (extracted.location) s.location = { name: extracted.location };
  }

  async handleInitialMessage(session, message) {
    const extracted = await this.extractTeamDetails(message);
    this.applyExtractedCore(session, extracted);
    return this.advanceFromCore(session);
  }

  async handleCoreCollection(session, message) {
    const s = session.state;
    const missingKey = this.getNextMissingCoreField(s);

    // When collecting level names, capture directly without re-running full team extraction
    if (missingKey === "levelNames" && s.levels > 0 && s.levelNames.length < s.levels) {
      const parts = message
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      const remaining = s.levels - s.levelNames.length;
      if (parts.length > 1) {
        s.levelNames.push(...parts.slice(0, remaining));
      } else if (message.trim()) {
        s.levelNames.push(message.trim());
      }
      return this.advanceFromCore(session);
    }

    const extracted = await this.extractTeamDetails(message);
    this.applyExtractedCore(session, extracted);

    // If LLM didn't catch it as a full sentence, assign directly to the missing field
    if (missingKey && message.trim()) {
      if (missingKey === "teamName" && !s.teamName) {
        s.teamName = message.trim();
      } else if (missingKey === "levels" && !s.levels) {
        const num = Number(message.match(/\d+/)?.[0]);
        if (!Number.isNaN(num) && num > 0) s.levels = num;
      } else if (missingKey === "manager" && !s.manager && s.pendingManagerSearch === null) {
        const lower = normalizeChoice(message);
        if (lower === "me" || lower === "myself") {
          const selfMgr = resolveSelfAsManager(session);
          if (selfMgr) s.manager = selfMgr;
          else s.pendingManagerSearch = "";
        } else {
          s.pendingManagerSearch = message.trim();
        }
      }
    }

    return this.advanceFromCore(session);
  }

  getNextMissingCoreField(s) {
    if (!s.teamName) return "teamName";
    if (!s.levels) return "levels";
    if (s.levelNames.length < s.levels) return "levelNames";
    if (!s.manager && s.pendingManagerSearch === null) return "manager";
    return null;
  }

  advanceFromCore(session) {
    const s = session.state;
    const missing = this.getNextMissingCoreField(s);

    if (missing) {
      session.step = "collect_core";
      const nextLevelIndex = s.levelNames.length + 1;
      const prompts = {
        teamName: "What would you like to name this team?",
        levels: "How many levels should this team have?",
        levelNames: `What would you like to name Level ${nextLevelIndex} (of ${s.levels})?`,
        manager: "Who will be the Manager for this team?",
      };
      return this.buildResponse(session, {
        message: prompts[missing],
      });
    }

    // Resolve manager against existing employee list to get employee ID
    if (!s.manager && s.pendingManagerSearch !== null) {
      session.step = "manager_select";
      s.awaitingAction = "FETCH_MANAGERS";
      const search = s.pendingManagerSearch;
      return this.buildResponse(session, {
        message: search
          ? `Looking up "${search}" in your employee list...`
          : "Fetching employee list to select a Manager...",
        pendingApiAction: {
          action: "FETCH_MANAGERS",
          method: "GET",
          payload: { search },
        },
      });
    }

    // All core details captured -> move to Department (or next unset step)
    if (!s.department) {
      return this.promptEntityStep(session, "department", {
        prefix: "Got it! I've captured the following details:",
      });
    }
    return this.promptShiftStep(session);
  }

  handleManagerSelection(session, message) {
    const s = session.state;
    const picked = matchItemFromList(s.availableItems, message);
    if (!picked) {
      return this.buildResponse(session, {
        message: "Please select a valid Manager from the list:",
        options: s.availableItems.map((emp) => {
          const id = emp.id ?? emp.empId ?? emp._id;
          const name = emp.name ?? emp.employeeName;
          return { label: `${name} (ID: ${id})`, value: String(id) };
        }),
      });
    }

    s.manager = {
      id: picked.id ?? picked.empId ?? picked._id,
      name: picked.name ?? picked.employeeName,
    };
    s.pendingManagerSearch = null;
    s.availableItems = [];
    return this.advanceFromCore(session);
  }

  // =========================================================================
  // SHARED ENTITY STEP (Department, Client, Location)
  // =========================================================================

  promptEntityStep(session, entityKey, { prefix = "" } = {}) {
    const cfg = ENTITY_CONFIG[entityKey];
    session.step = entityKey;
    session.subStep = "choose_mode";
    session.state.availableItems = [];

    const options = [
      { label: `Select Existing ${cfg.label}`, value: cfg.selectValue },
      { label: `Create New ${cfg.label}`, value: cfg.createValue },
    ];
    if (cfg.optional) {
      options.push({ label: "Skip", value: cfg.skipValue });
    }

    const message = prefix ? `${prefix}\n\n${cfg.askPrompt}` : cfg.askPrompt;
    return this.buildResponse(session, { message, options });
  }

  async handleEntityStep(session, entityKey, message) {
    const cfg = ENTITY_CONFIG[entityKey];
    const s = session.state;
    const choice = normalizeChoice(message);

    // Handle Skip if optional
    if (cfg.optional && (choice === cfg.skipValue || choice === "skip")) {
      s[entityKey] = null;
      return this.moveAfterEntity(session, cfg.nextStep);
    }

    // Handle "Select Existing"
    if (
      choice === cfg.selectValue ||
      choice === `select existing ${cfg.label.toLowerCase()}` ||
      choice === "select existing"
    ) {
      session.subStep = "awaiting_list";
      s.awaitingAction = cfg.fetchAction;
      return this.buildResponse(session, {
        message: `Fetching existing ${cfg.label.toLowerCase()}s...`,
        pendingApiAction: {
          action: cfg.fetchAction,
          method: "GET",
          payload: {},
        },
      });
    }

    // Handle "Create New"
    if (
      choice === cfg.createValue ||
      choice === `create new ${cfg.label.toLowerCase()}` ||
      choice === "create new"
    ) {
      session.subStep = "awaiting_new_name";
      return this.buildResponse(session, {
        message: cfg.createPrompt,
      });
    }

    // User is picking from a fetched list
    if (session.subStep === "selecting_from_list") {
      const picked = matchItemFromList(s.availableItems, message);
      if (!picked) {
        return this.buildResponse(session, {
          message: `I couldn't find that ${cfg.label.toLowerCase()}. Please select one from the options below or create a new one.`,
          options: [
            ...s.availableItems.map((item) => ({
              label: item.name || item.label,
              value: String(item.id ?? item._id ?? item.name),
            })),
            { label: `Create New ${cfg.label}`, value: cfg.createValue },
          ],
        });
      }
      s[entityKey] = picked;
      session.subStep = null;
      return this.moveAfterEntity(session, cfg.nextStep);
    }

    // User typed the name for a new entity
    if (session.subStep === "awaiting_new_name") {
      const name = message.trim();
      if (!name) {
        return this.buildResponse(session, { message: cfg.createPrompt });
      }
      s.awaitingAction = cfg.createAction;
      return this.buildResponse(session, {
        message: `Creating ${cfg.label.toLowerCase()} "${name}"...`,
        pendingApiAction: {
          action: cfg.createAction,
          method: "POST",
          payload: { name },
        },
      });
    }

    // Fallback: re-prompt options
    return this.promptEntityStep(session, entityKey);
  }

  moveAfterEntity(session, nextStep) {
    if (nextStep === "shift") return this.promptShiftStep(session);
    if (nextStep === "location") return this.promptEntityStep(session, "location");
    if (nextStep === "create_team") return this.triggerCreateTeam(session);
    return this.promptEntityStep(session, nextStep);
  }

  // =========================================================================
  // SHIFT STEP & CREATE NEW SHIFT SUB-FLOW
  // =========================================================================

  promptShiftStep(session, prefix = "") {
    session.step = "shift";
    session.subStep = "choose_mode";
    const prompt = "Now, please tell me which shift this team will follow?";
    return this.buildResponse(session, {
      message: prefix ? `${prefix}\n${prompt}` : prompt,
      options: [
        { label: "General Shift (10:00 AM - 6:00 PM)", value: "general_shift" },
        { label: "Select Other Existing Shift", value: "select_shift" },
        { label: "Create a New Shift", value: "create_shift" },
      ],
    });
  }

  async handleShiftStep(session, message) {
    const s = session.state;
    const choice = normalizeChoice(message);

    if (choice === "general_shift" || choice.includes("general shift")) {
      s.shift = {
        id: 44,
        name: "General Shift",
        startTime: "10:00 AM",
        endTime: "6:00 PM",
        dailyWorkHours: "8 Hours",
        isDefault: true,
      };
      return this.promptEntityStep(session, "client", {
        prefix: 'Shift set to "General Shift (10:00 AM - 6:00 PM)".',
      });
    }

    if (choice === "select_shift" || choice.includes("existing shift")) {
      session.subStep = "awaiting_list";
      s.awaitingAction = "FETCH_SHIFTS";
      return this.buildResponse(session, {
        message: "Fetching existing shifts...",
        pendingApiAction: {
          action: "FETCH_SHIFTS",
          method: "GET",
          payload: {},
        },
      });
    }

    if (choice === "create_shift" || choice.includes("new shift")) {
      session.step = "create_shift";
      session.subStep = "collecting";
      s.shiftDraft = {
        name: null,
        startTime: null,
        dailyWorkHours: null,
        firstWorkingDay: null,
        totalWorkingDays: null,
      };
      return this.promptNextShiftField(session);
    }

    if (session.subStep === "selecting_from_list") {
      const picked = matchItemFromList(s.availableItems, message);
      if (!picked) {
        return this.buildResponse(session, {
          message: "Please select a shift from the list or create a new shift.",
          options: [
            ...s.availableItems.map((item) => ({
              label: item.name || item.label,
              value: String(item.id ?? item._id ?? item.name),
            })),
            { label: "Create a New Shift", value: "create_shift" },
          ],
        });
      }
      s.shift = picked;
      session.subStep = null;
      return this.promptEntityStep(session, "client");
    }

    return this.promptShiftStep(session);
  }

  async handleCreateShiftSubFlow(session, message) {
    const s = session.state;
    const draft = s.shiftDraft;
    const choice = normalizeChoice(message);

    // Confirmation state
    if (session.subStep === "confirm") {
      if (choice === "confirm_create_shift" || choice === "yes" || choice.includes("yes, create")) {
        s.awaitingAction = "CREATE_SHIFT";
        return this.buildResponse(session, {
          message: `Creating shift "${draft.name}"...`,
          pendingApiAction: {
            action: "CREATE_SHIFT",
            method: "POST",
            payload: { ...draft },
          },
        });
      }

      if (choice === "edit_shift_details" || choice === "no" || choice.includes("edit")) {
        session.subStep = "choose_edit_field";
        return this.buildResponse(session, {
          message: "Which detail would you like to edit?",
          options: SHIFT_FIELDS.map((f) => ({ label: f.label, value: `edit_${f.key}` })),
        });
      }

      return this.promptShiftConfirmation(session);
    }

    // Choosing which field to edit
    if (session.subStep === "choose_edit_field") {
      const field = SHIFT_FIELDS.find(
        (f) => choice === `edit_${f.key.toLowerCase()}` || choice === f.label.toLowerCase() || choice === f.key.toLowerCase()
      );
      if (!field) {
        return this.buildResponse(session, {
          message: "Please select which shift detail you'd like to edit:",
          options: SHIFT_FIELDS.map((f) => ({ label: f.label, value: `edit_${f.key}` })),
        });
      }
      s.editingShiftField = field.key;
      session.subStep = "editing_field";
      return this.buildResponse(session, { message: field.prompt });
    }

    // Updating the edited field
    if (session.subStep === "editing_field" && s.editingShiftField) {
      draft[s.editingShiftField] = message.trim();
      s.editingShiftField = null;
      return this.promptShiftConfirmation(session);
    }

    // Normal sequential/smart collection of the 5 shift fields
    const nextField = SHIFT_FIELDS.find((f) => !draft[f.key]);
    const extracted = await this.extractShiftDetails(message, nextField?.key || null);

    for (const f of SHIFT_FIELDS) {
      if (extracted[f.key] !== undefined && extracted[f.key] !== null && extracted[f.key] !== "") {
        draft[f.key] = String(extracted[f.key]).trim();
      }
    }

    return this.promptNextShiftField(session);
  }

  promptNextShiftField(session) {
    const nextField = SHIFT_FIELDS.find((f) => !session.state.shiftDraft[f.key]);
    if (nextField) {
      session.subStep = "collecting";
      return this.buildResponse(session, {
        message: nextField.prompt,
      });
    }
    return this.promptShiftConfirmation(session);
  }

  promptShiftConfirmation(session) {
    session.subStep = "confirm";
    return this.buildResponse(session, {
      message: "Please confirm your new shift details. Are you sure you want to create this shift?",
      shiftPreview: { ...session.state.shiftDraft },
      options: [
        { label: "Yes, Create Shift", value: "confirm_create_shift" },
        { label: "No, Edit Details", value: "edit_shift_details" },
      ],
    });
  }

  // =========================================================================
  // FINAL CREATE TEAM ACTION
  // =========================================================================

  triggerCreateTeam(session) {
    const s = session.state;
    session.step = "create_team";
    s.awaitingAction = "CREATE_TEAM";

    return this.buildResponse(session, {
      message: `Creating team "${s.teamName}"...`,
      pendingApiAction: {
        action: "CREATE_TEAM",
        method: "POST",
        payload: {
          teamName: s.teamName,
          levels: s.levels,
          levelNames: s.levelNames,
          managerId: s.manager?.id ?? null,
          departmentId: s.department?.id ?? s.department?._id ?? null,
          shiftId: s.shift?.id ?? s.shift?._id ?? null,
          clientId: s.client?.id ?? s.client?._id ?? null,
          locationId: s.location?.id ?? s.location?._id ?? null,
          createdByEmpId: session.user?.emp_id ?? session.user?.empId ?? session.user?.id ?? null,
          manager: s.manager,
          department: s.department,
          shift: s.shift,
          client: s.client,
          location: s.location,
        },
      },
    });
  }

  // =========================================================================
  // HANDLE API ACTION RESULTS FROM CLIENT
  // =========================================================================

  handleActionResult(session, actionResult) {
    const s = session.state;
    const { action, success = true, data = null, error = null } = actionResult;
    s.awaitingAction = null;

    if (!success) {
      return this.buildResponse(session, {
        message: `Action "${action}" failed: ${error || "Unknown error"}. Please try again.`,
      });
    }

    switch (action) {
      case "FETCH_MANAGERS": {
        const items = Array.isArray(data) ? data : [];
        if (!items.length) {
          s.pendingManagerSearch = null;
          session.step = "collect_core";
          return this.buildResponse(session, {
            message: "I couldn't find that employee. Please enter a valid Manager name:",
          });
        }
        const search = (s.pendingManagerSearch || "").toLowerCase();
        const exactMatch =
          items.length === 1
            ? items[0]
            : items.find(
                (emp) => String(emp.name ?? emp.employeeName ?? "").toLowerCase() === search
              );

        if (exactMatch) {
          s.manager = {
            id: exactMatch.id ?? exactMatch.empId ?? exactMatch._id,
            name: exactMatch.name ?? exactMatch.employeeName,
          };
          s.pendingManagerSearch = null;
          s.availableItems = [];
          return this.advanceFromCore(session);
        }

        s.availableItems = items;
        session.step = "manager_select";
        return this.buildResponse(session, {
          message: "Multiple employees found. Please select the Manager:",
          options: items.map((emp) => {
            const id = emp.id ?? emp.empId ?? emp._id;
            const name = emp.name ?? emp.employeeName;
            return { label: `${name} (ID: ${id})`, value: String(id) };
          }),
        });
      }

      case "FETCH_DEPARTMENTS":
        return this.handleFetchedList(session, "department", data);
      case "CREATE_DEPARTMENT":
        s.department = data || { name: "New Department" };
        return this.promptShiftStep(
          session,
          `Department "${s.department.name}" has been created!`
        );

      case "FETCH_SHIFTS": {
        const items = Array.isArray(data) ? data : [];
        if (!items.length) {
          return this.promptShiftStep(session, "No existing shifts found.");
        }
        s.availableItems = items;
        session.subStep = "selecting_from_list";
        return this.buildResponse(session, {
          message: "Please select a shift:",
          options: [
            ...items.map((item) => ({
              label: item.name || item.label,
              value: String(item.id ?? item._id ?? item.name),
            })),
            { label: "Create a New Shift", value: "create_shift" },
          ],
        });
      }

      case "CREATE_SHIFT":
        s.shift = data || { ...s.shiftDraft };
        return this.promptEntityStep(session, "client", {
          prefix: `Shift "${s.shift.name}" has been created!`,
        });

      case "FETCH_CLIENTS":
        return this.handleFetchedList(session, "client", data);
      case "CREATE_CLIENT":
        s.client = data || { name: "New Client" };
        return this.promptEntityStep(session, "location", {
          prefix: `Client "${s.client.name}" has been created!`,
        });

      case "FETCH_LOCATIONS":
        return this.handleFetchedList(session, "location", data);
      case "CREATE_LOCATION":
        s.location = data || { name: "New Location" };
        return this.triggerCreateTeam(session);

      case "CREATE_TEAM":
        session.step = "completed";
        session.subStep = null;
        return this.buildResponse(session, {
          message: `Your team "${s.teamName}" has been successfully created!`,
          completed: true,
          team: data || {
            teamName: s.teamName,
            levels: s.levels,
            levelNames: s.levelNames,
            manager: s.manager,
            department: s.department,
            shift: s.shift,
            client: s.client,
            location: s.location,
          },
        });

      default:
        return this.buildResponse(session, {
          message: `Received unexpected action result for "${action}".`,
        });
    }
  }

  handleFetchedList(session, entityKey, data) {
    const cfg = ENTITY_CONFIG[entityKey];
    const items = Array.isArray(data) ? data : [];
    if (!items.length) {
      session.subStep = "awaiting_new_name";
      return this.buildResponse(session, {
        message: `No existing ${cfg.label.toLowerCase()}s found. ${cfg.createPrompt}`,
      });
    }

    session.state.availableItems = items;
    session.subStep = "selecting_from_list";
    const options = [
      ...items.map((item) => ({
        label: item.name || item.label,
        value: String(item.id ?? item._id ?? item.name),
      })),
      { label: `Create New ${cfg.label}`, value: cfg.createValue },
    ];
    if (cfg.optional) {
      options.push({ label: "Skip", value: cfg.skipValue });
    }

    return this.buildResponse(session, {
      message: `Please select a ${cfg.label.toLowerCase()}:`,
      options,
    });
  }

  // =========================================================================
  // STRUCTURED RESPONSE BUILDER
  // =========================================================================

  buildResponse(session, extra = {}) {
    const s = session.state;
    return {
      success: true,
      sessionId: session.sessionId,
      workflow: session.workflow,
      step: session.step,
      subStep: session.subStep,
      captured: {
        teamName: s.teamName,
        levels: s.levels,
        levelNames: s.levelNames,
        manager: s.manager?.name || null,
        managerId: s.manager?.id ?? null,
        department: s.department?.name || null,
        departmentId: s.department?.id ?? s.department?._id ?? null,
        shift: s.shift?.name || null,
        shiftId: s.shift?.id ?? s.shift?._id ?? null,
        client: s.client?.name || null,
        clientId: s.client?.id ?? s.client?._id ?? null,
        location: s.location?.name || null,
        locationId: s.location?.id ?? s.location?._id ?? null,
      },
      options: extra.options || [],
      pendingApiAction: extra.pendingApiAction || null,
      completed: extra.completed || false,
      ...extra,
    };
  }
}
