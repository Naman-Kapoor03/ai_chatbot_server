// src/ai/workflows/intentParameterRegistry.js
import { INTENT_TABLE_MAP } from "../sql/schemaRegistry.js";

/**
 * Configurable application-level defaults for intents that have valid,
 * non-arbitrary defaults in the HRMS domain.
 *
 * NOTE: Intents like `attendance_history`, `leave_history`, and `timesheet_details`
 * intentionally have NO default `date_range` so the Query Completeness Checker
 * asks the user instead of inventing an arbitrary range.
 */
export const DEFAULT_APPLICATION_DEFAULTS = Object.freeze({
  team_attendance_presence: Object.freeze({ date_range: "today" }),
  pending_timesheets: Object.freeze({ status: "pending" }),
  pending_leaves: Object.freeze({ status: "pending" }),
  pending_wfh: Object.freeze({ status: "pending" }),
  pending_compoff: Object.freeze({ status: "pending" }),
  pending_same_day_actions: Object.freeze({ date_range: "today", status: "pending" }),
  pending_all: Object.freeze({ status: "pending" }),
  leave_balance: Object.freeze({ cycle: "current" }),
  holiday_calendar: Object.freeze({ year: "current" }),
});

/**
 * Intent-specific parameter requirements for all 39 intents in `INTENT_TABLE_MAP`.
 *
 * Parameter keys:
 * - `target_scope`: Employee, team, or "my/self" identification (or "all/team" for manager-wide queries)
 * - `date_range`: Explicit date, month, week, or start/end range
 * - `leave_type`: Specific leave type (optional unless explicitly needed)
 * - `team_or_employee`: Either a team name/ID or an employee
 * - `project_or_team`: Project name/code or team/employee scope
 * - `analytical_criteria`: Recurrence / comparison / pattern definition when analytical clarity is required
 */
export const INTENT_PARAMETER_REGISTRY = Object.freeze({
  // Timesheets
  pending_timesheets: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Pending/unsubmitted weekly timesheets for team or specific employee",
  }),
  timesheet_details: Object.freeze({
    required: ["target_scope", "date_range"],
    optional: ["project"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Detailed timesheet hours/entries for an employee or team over a date/week range",
  }),
  timesheet_reminders: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: false,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Timesheet reminder logs and acknowledgments",
  }),

  // Attendance
  team_attendance_presence: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Current/today presence, in/out status, or punch timings",
  }),
  attendance_history: Object.freeze({
    required: ["target_scope", "date_range"],
    optional: ["metric"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Historical attendance, punch timings, break hours, or effective hours for a specific date/range",
  }),
  attendance_regularization: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range", "status"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Attendance regularization requests",
  }),
  attendance_addresses: Object.freeze({
    required: ["target_scope"],
    optional: [],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Employee registered attendance/check-in addresses",
  }),
  pending_same_day_actions: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: false,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Pending same-day attendance actions and exceptions",
  }),
  attendance_exceptions: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Attendance exceptions and exception logs",
  }),
  attendance_exception_config: Object.freeze({
    required: [],
    optional: [],
    supportsSelfResolution: false,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Global attendance exception rules and configurations",
  }),

  // Leave
  pending_leaves: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range", "leave_type"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Pending leave applications awaiting approval",
  }),
  leave_balance: Object.freeze({
    required: ["target_scope"],
    optional: ["leave_type"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Remaining or available leave balance for an employee or self",
  }),
  leave_history: Object.freeze({
    required: ["target_scope"],
    optional: ["date_range", "leave_type", "status"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Past or taken leaves for an employee or team",
  }),
  leave_details: Object.freeze({
    required: ["target_scope"],
    optional: ["date_range", "leave_type", "status"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Specific leave application details and audit logs",
  }),
  leave_policy: Object.freeze({
    required: [],
    optional: ["leave_type"],
    supportsSelfResolution: false,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Leave types and leave policy configuration in database",
  }),

  // Work From Home
  pending_wfh: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Pending Work From Home requests",
  }),
  wfh_details: Object.freeze({
    required: ["target_scope"],
    optional: ["date_range", "status"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Work From Home request details or history",
  }),

  // Comp-off
  pending_compoff: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Pending comp-off applications",
  }),
  compoff_details: Object.freeze({
    required: ["target_scope"],
    optional: ["date_range", "status"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Comp-off application details and balances",
  }),

  // Holidays
  holiday_calendar: Object.freeze({
    required: [],
    optional: ["date_range", "location"],
    supportsSelfResolution: false,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Company holiday calendar",
  }),

  // Shift and Roster
  team_roster: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Team roster schedule",
  }),
  shift_details: Object.freeze({
    required: [],
    optional: ["target_scope", "shift_name"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Shift timings and employee shift details",
  }),
  employee_shift_history: Object.freeze({
    required: ["target_scope"],
    optional: ["date_range"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Historical shift assignments for an employee",
  }),
  employee_shift_config: Object.freeze({
    required: ["target_scope"],
    optional: [],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Employee-specific shift configuration",
  }),
  roster_details: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Detailed roster schedule entries",
  }),
  shift_swap: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range", "status"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Shift swap requests",
  }),
  roster_configuration: Object.freeze({
    required: [],
    optional: [],
    supportsSelfResolution: false,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Global roster rules and configuration",
  }),
  shift_requirements: Object.freeze({
    required: [],
    optional: ["shift_name", "date_range"],
    supportsSelfResolution: false,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Headcount/shift staffing requirements",
  }),
  work_pattern: Object.freeze({
    required: ["target_scope"],
    optional: ["date_range", "analytical_criteria"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: true,
    description: "Work pattern, recurring break/punch behavior, or schedule pattern analysis",
  }),

  // Notifications
  attendance_notifications: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Late clock-in, missing start time, and shift end notification logs",
  }),

  // Employee Directory & Master
  employee_directory_contact: Object.freeze({
    required: ["target_scope"],
    optional: [],
    supportsSelfResolution: true,
    allowTeamWide: false,
    requiresAnalyticalClarity: false,
    description: "Employee email, phone number, or employee code lookup",
  }),
  employee_details: Object.freeze({
    required: ["target_scope"],
    optional: [],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Employee profile, designation, department, location, or joining details",
  }),

  // Projects, Clients, Team Hierarchy & Organization
  project_details: Object.freeze({
    required: [],
    optional: ["project_or_team", "status"],
    supportsSelfResolution: false,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Project metadata, client, and team project allocations",
  }),
  employee_project_allocation: Object.freeze({
    required: [],
    optional: ["target_scope", "project_or_team"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Employee allocations to projects and allocation percentages",
  }),
  team_hierarchy: Object.freeze({
    required: [],
    optional: ["team_or_employee"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Team hierarchy, levels, reporting structure, and team allocations",
  }),
  organization_structure: Object.freeze({
    required: [],
    optional: ["department", "business_unit", "location"],
    supportsSelfResolution: false,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "Departments, business units, office locations, and clients",
  }),

  // Combined Pending Actions
  pending_all: Object.freeze({
    required: [],
    optional: ["target_scope", "date_range"],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "All pending approvals across leaves, timesheets, WFH, comp-off, and regularization",
  }),

  // Guard Intents
  mutation_attempt: Object.freeze({
    required: [],
    optional: [],
    supportsSelfResolution: false,
    allowTeamWide: false,
    requiresAnalyticalClarity: false,
    description: "Blocked write/approval/mutation intent",
  }),
  out_of_scope: Object.freeze({
    required: [],
    optional: [],
    supportsSelfResolution: false,
    allowTeamWide: false,
    requiresAnalyticalClarity: false,
    description: "Out of scope intent",
  }),
});

/**
 * Retrieve the completeness specification for a given intent, merged with
 * any application-level default overrides.
 */
export function getIntentParameterSpec(intent, applicationDefaults = {}) {
  const base = INTENT_PARAMETER_REGISTRY[intent] || {
    required: [],
    optional: [],
    supportsSelfResolution: true,
    allowTeamWide: true,
    requiresAnalyticalClarity: false,
    description: "General database query",
  };

  const mergedDefaults = {
    ...(DEFAULT_APPLICATION_DEFAULTS[intent] || {}),
    ...(applicationDefaults?.[intent] || {}),
  };

  const knownInSchema = Object.prototype.hasOwnProperty.call(INTENT_TABLE_MAP, intent);

  return {
    intent,
    knownInSchema,
    ...base,
    defaults: mergedDefaults,
  };
}
