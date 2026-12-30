// src/ai/sql/schemaRegistry.js

export const TABLE_SCHEMAS = {
  // =====================================================
  // UPDATED EXISTING TABLES
  // =====================================================

  accounts_employee: {
    description:
      "Employee master and reporting hierarchy. Used for employee identity, manager relationships, team scoping and attendance/shift references. Sensitive PII and financial columns are intentionally excluded.",
    columns: [
      "id (bigint PK)",
      "user_id (bigint FK -> accounts_user.id)",
      "employee_code (varchar(50) UNIQUE)",
      "designation_id (bigint FK -> accounts_designation.id, nullable)",
      "level (smallint)",
      "manager_id (bigint FK -> accounts_employee.id, nullable)",
      "timesheet_approver_id (bigint FK -> accounts_employee.id, nullable)",
      "business_unit_id (bigint FK -> organization_businessunit.id, nullable)",
      "department_id (bigint FK -> organization_department.id, nullable)",
      "date_of_joining (date)",
      "is_active (boolean)",
      "auto_timesheet (boolean)",
      "auto_submit_after_hours (integer)",
      "auto_approve_after_hours (float, nullable)",
      "rfid_card_number (varchar(15), UNIQUE, nullable)",
      "is_rfid_verified (boolean)",
      "shift_id (bigint FK -> attendance_shift.id, nullable)",
      "linkedin_url (varchar, nullable)",
      "github_url (varchar, nullable)",
      "specialisation (varchar(100), nullable)",
      "languages (jsonb, nullable)",
      "date_of_birth (date, nullable)",
      "date_of_marriage (date, nullable)",
      "gender (varchar(1), nullable)",
      "marital_status (varchar(1), nullable)",
      "blood_group (varchar(3), nullable)",
      "nationality (varchar(100), nullable)",
      "is_physically_handicapped (boolean)",
      "base_node (boolean, nullable)",
      "top_node (boolean, nullable)",
      "parent_node (boolean, nullable)",
      "timesheet_approval_required (boolean, nullable)",
      "timesheet_approval_type (varchar(100), nullable)",
      "job_types (varchar(100))",
      "emergency_contact_name (varchar(100), nullable)",
      "emergency_contact_phone (varchar(15), nullable)",
      "current_address (text, nullable)",
      "permanent_address (text, nullable)",
      "bank_name (varchar(100), nullable)",
      "probation_end_date (date, nullable)",
      "confirmation_date (date, nullable)",
      "resignation_date (date, nullable)",
      "relieving_date (date, nullable)",
      "reason_for_leaving (text, nullable)",
      "location_id (bigint FK -> organization_location.id, nullable)",
      "max_days (integer, nullable)",
      "daily_capacity (integer, nullable)",
      "total_capacity (integer, nullable)",
      "min_hours (decimal(6,2), nullable)",
      "reminder_after_hours (integer, nullable)",
      "start_time_missing (integer, nullable)",
      "start_time_missing_is_enabled (boolean, nullable)",
      "is_enabled (boolean)",
      "profile_image (varchar, nullable)",
      "work_type (varchar(20))",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  attendance_shift: {
    description:
      "Shift master containing shift timings, working days, duration and active status.",
    columns: [
      "id (bigint PK)",
      "name (varchar(100))",
      "start_time (time)",
      "end_time (time)",
      "working_days (jsonb)",
      "working_days_count (integer)",
      "total_work_hours (float, nullable)",
      "is_night_shift (boolean)",
      "is_active (boolean)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  weekly_timesheet: {
    description:
      "Weekly employee timesheet summary. Status values are lowercase: 'draft', 'submitted', 'approved', 'rejected'. 'submitted' represents a submitted timesheet awaiting approval.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "week_start (date)",
      "week_end (date)",
      "total_timesheet_hours (decimal(10,2))",
      "total_attendance_hours (decimal(10,2))",
      "status (varchar(20))",
      "remarks (text, nullable)",
      "submitted_at (timestamptz, nullable)",
      "approved_at (timestamptz, nullable)",
      "auto_approved (boolean)",
      "auto_approved_rule_id (bigint FK -> automation_automationrule.id, nullable)",
      "auto_approved_at (timestamptz, nullable)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  timesheet_entry: {
    description:
      "Daily employee timesheet entries. Status values are lowercase: 'draft', 'submitted', 'approved', 'rejected'.",
    columns: [
      "id (bigint PK)",
      "timesheet_id (bigint FK -> weekly_timesheet.id)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "work_date (date)",
      "attendance_hours (decimal(5,2))",
      "old_timesheet_hours (decimal(5,2))",
      "updated_timesheet_hours (decimal(5,2))",
      "project_name (varchar(255), nullable)",
      "task_name (varchar(255), nullable)",
      "comments (text, nullable)",
      "status (varchar(20))",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  attendance_leaveapplication: {
    description:
      "Employee leave applications. Status values: 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "leave_type_id (bigint FK -> attendance_leavetype.id)",
      "start_date (date)",
      "end_date (date)",
      "leave_day_type (varchar(20))",
      "reason (text)",
      "status (varchar(20))",
      "auto_approved (boolean)",
      "auto_approved_rule_id (bigint FK -> automation_automationrule.id, nullable)",
      "auto_approved_at (timestamptz, nullable)",
      "applied_at (timestamptz)",
      "action_by_id (bigint FK -> accounts_employee.id, nullable)",
      "action_at (timestamptz, nullable)",
      "rejection_reason (text, nullable)",
      "maternity_count (integer, nullable)",
      "blocker_rule_id (bigint FK -> automation_automationrule.id, nullable)",
      "is_emergency_override (boolean)"
    ]
  },

  attendance_leavetype: {
    description:
      "Leave type master and leave policy configuration, including accrual, carry-forward, document requirements and encashment rules.",
    columns: [
      "id (bigint PK)",
      "name (varchar(100))",
      "code (varchar(20))",
      "category (varchar(20))",
      "accrual_type (varchar(20))",
      "accrual_rate (float)",
      "max_days_per_year (integer)",
      "is_billable (boolean)",
      "carry_forward_allowed (boolean)",
      "carry_forward_limit (integer, nullable)",
      "carry_forward_min_balance (integer)",
      "document_required (boolean)",
      "apply_before_days (integer)",
      "maternity_type (varchar(20), nullable)",
      "maternity_benefits (jsonb)",
      "encashment_allowed (boolean)",
      "encashment_after_months (integer, nullable)",
      "encashment_max_days (integer)",
      "encashment_slabs (jsonb)",
      "encashment_frequency (varchar(20))"
    ]
  },

  wfh_application: {
    description:
      "Employee work-from-home and remote-work applications. Status values: 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "start_date (date)",
      "end_date (date)",
      "reason (text)",
      "status (varchar(20))",
      "request_type (varchar(10))",
      "day_type (varchar(20))",
      "converted_from_leave_id (bigint FK -> attendance_leaveapplication.id, nullable)",
      "applied_at (timestamptz)",
      "action_by_id (bigint FK -> accounts_employee.id, nullable)",
      "action_at (timestamptz, nullable)",
      "rejection_reason (text, nullable)"
    ]
  },

  attendance_exceptions: {
    description:
      "Attendance exception records and manager review workflow. Status values include 'PENDING', 'UNDER_REVIEW', 'CLARIFICATION_REQUESTED', 'APPROVED', 'REJECTED', 'RESOLVED'. Exception types include 'MISSING_OFFICE_PUNCH', 'LATE_PUNCH_IN', 'EARLY_PUNCH_OUT', 'LEAVE_TO_OFFICE', 'OFFICE_TO_WFH', 'OFFICE_TO_LEAVE', 'WFH_TO_OFFICE'.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "manager_id (bigint FK -> accounts_employee.id, nullable)",
      "exception_date (date)",
      "expected_status (varchar(50))",
      "actual_status (varchar(50))",
      "exception_type (varchar(50))",
      "status (varchar(30))",
      "attendance_punch_id (bigint FK -> attendance_keka.id, nullable)",
      "leave_application_id (bigint FK -> attendance_leaveapplication.id, nullable)",
      "wfh_application_id (bigint FK -> wfh_application.id, nullable)",
      "source_reference (varchar(255), nullable)",
      "details (jsonb)",
      "reason (text, nullable)",
      "detected_at (timestamptz)",
      "manager_action (varchar(50), nullable)",
      "manager_remarks (text, nullable)",
      "action_by_id (bigint FK -> accounts_user.id, nullable)",
      "action_at (timestamptz, nullable)",
      "clarification_text (text, nullable)",
      "clarification_requested_at (timestamptz, nullable)",
      "clarification_response (text, nullable)",
      "clarification_responded_at (timestamptz, nullable)",
      "resolved_at (timestamptz, nullable)",
      "in_app_notified (boolean)",
      "whatsapp_notified (boolean)",
      "whatsapp_notified_at (timestamptz, nullable)",
      "notification_error (text, nullable)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  attendance_keka: {
    description:
      "Biometric, RFID and app-based punch logs. CRITICAL: direction = 0 means PUNCH IN (inside office); direction = 1 means PUNCH OUT (outside office).",
    columns: [
      "id (bigint PK)",
      "userid (varchar(50))",
      "logtime (timestamptz)",
      "direction (integer: 0 = PUNCH IN, 1 = PUNCH OUT)",
      "employeeid (integer, nullable)",
      "employeename (varchar(200), nullable)",
      "employeecode (varchar(50), nullable)",
      "departmentid (integer, nullable)",
      "companyid (integer, nullable)",
      "employee_id (bigint FK -> accounts_employee.id, nullable)",
      "employeerfidnumber (varchar(100), nullable)",
      "completion_time (timestamptz, nullable)",
      "whatsapp_alert_sent (boolean, nullable)",
      "weekly_alert_sent (boolean, nullable)",
      "punch_source (varchar(20), nullable)",
      "latitude (float, nullable)",
      "longitude (float, nullable)",
      "location_name (varchar(255), nullable)",
      "created_at (timestamptz)"
    ]
  },

  // =====================================================
  // NEW TIMESHEET TABLES
  // =====================================================

  attendance_timesheetreminderacknowledgment: {
    description:
      "Employee acknowledgment records for weekly timesheet reminders.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "acknowledged_at (timestamptz)",
      "source (varchar(20))",
      "button_id (varchar(50), nullable)"
    ]
  },

  attendance_weeklytimesheetreminder: {
    description:
      "Weekly timesheet reminder delivery records for employees.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "week_start (date)",
      "sent_at (timestamptz)"
    ]
  },

  // =====================================================
  // NEW CORE ATTENDANCE TABLES
  // =====================================================

  attendance: {
    description:
      "Employee attendance punch records containing device, Wi-Fi and GPS information. Status represents attendance punch status such as IN or OUT.",
    columns: [
      "id (bigint PK)",
      "device_id (varchar(255))",
      "ssid (varchar(255))",
      "latitude (float)",
      "longitude (float)",
      "altitude (float)",
      "status (varchar(10))",
      "timestamp (timestamptz)",
      "notified_8hrs (boolean)"
    ]
  },

  attendance_attendanceregularization: {
    description:
      "Attendance regularization and missed-punch correction requests. Status values: 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'. regularization_type values include 'UPDATE' and 'REQUEST'.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "date (date)",
      "requested_punches (jsonb)",
      "reason (text)",
      "regularization_type (varchar(20))",
      "status (varchar(20))",
      "requested_at (timestamptz)",
      "action_by_id (bigint FK -> accounts_employee.id, nullable)",
      "action_at (timestamptz, nullable)",
      "rejection_reason (text, nullable)"
    ]
  },

  Employeeattendanceaddress: {
    description:
      "Employee attendance address and geofence configuration. Address approval status values: 'PENDING', 'APPROVED', 'REJECTED'.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "address_title (varchar(150), nullable)",
      "addressLine1 (varchar(255), nullable)",
      "addressLine2 (varchar(255), nullable)",
      "landmark (varchar(100), nullable)",
      "city (varchar(100), nullable)",
      "state (varchar(100), nullable)",
      "country (varchar(100), nullable)",
      "pincode (varchar(20), nullable)",
      "address (text, nullable)",
      "latitude (varchar(100))",
      "longitude (varchar(100))",
      "radius_meters (integer)",
      "addressType (varchar(50), nullable)",
      "isDefault (boolean)",
      "status (varchar(20))",
      "approved_by_id (bigint FK -> accounts_employee.id, nullable)",
      "approved_at (timestamptz, nullable)",
      "rejection_reason (text)",
      "is_active (boolean)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  // =====================================================
  // NEW ATTENDANCE EXCEPTION TABLES
  // =====================================================

  attendance_exception_logs: {
    description:
      "Audit history for attendance exception actions. action_type values include 'CREATED', 'APPROVED', 'REJECTED', 'CLARIFICATION_REQUESTED', 'RESOLVED'.",
    columns: [
      "id (bigint PK)",
      "exception_id (bigint FK -> attendance_exceptions.id)",
      "action_by_id (bigint FK -> accounts_user.id, nullable)",
      "action_type (varchar(50))",
      "previous_status (varchar(30), nullable)",
      "new_status (varchar(30))",
      "remarks (text, nullable)",
      "metadata (jsonb)",
      "created_at (timestamptz)"
    ]
  },

  attendance_exception_configs: {
    description:
      "Global, shift-level and team-level attendance exception policy configuration. NULL shift_id and team_id indicate broader/global configuration.",
    columns: [
      "id (bigint PK)",
      "shift_id (bigint FK -> attendance_shift.id, nullable)",
      "team_id (bigint FK -> organization_team.id, nullable)",
      "same_day_exception_hours (decimal(4,2))",
      "is_enabled (boolean)",
      "missing_punch_delay_minutes (integer)",
      "late_grace_minutes (integer)",
      "immediate_notification_enabled (boolean)",
      "whatsapp_notification_enabled (boolean)",
      "created_at (timestamptz, nullable)",
      "updated_at (timestamptz)"
    ]
  },

  // =====================================================
  // NEW LEAVE TABLES
  // =====================================================

  attendance_leavebalance: {
    description:
      "Current employee leave balance by leave type. Remaining balance can be calculated as total_days minus used_days.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "leave_type_id (bigint FK -> attendance_leavetype.id)",
      "total_days (float)",
      "used_days (float)"
    ]
  },

  attendance_leavebalancehistory: {
    description:
      "Historical leave balance transactions, including accrual, leave deduction, manual adjustment, carry-forward, encashment and reversal.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "leave_type_id (bigint FK -> attendance_leavetype.id)",
      "transaction_date (date)",
      "change (float)",
      "balance (float)",
      "transaction_type (varchar(30))",
      "reason (varchar(255))",
      "created_at (timestamptz)"
    ]
  },

  attendance_leavelog: {
    description:
      "Audit log of leave application actions, including approval and rejection history.",
    columns: [
      "id (bigint PK)",
      "leave_id (bigint FK -> attendance_leaveapplication.id)",
      "action (varchar(50))",
      "action_by_id (bigint FK -> accounts_user.id, nullable)",
      "remarks (text, nullable)",
      "created_at (timestamptz)"
    ]
  },

  // =====================================================
  // NEW COMP-OFF AND HOLIDAY TABLES
  // =====================================================

  compoff_application: {
    description:
      "Employee compensatory-off applications for working on holidays or weekly offs. Status values: 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "worked_date (date)",
      "day_type (varchar(15))",
      "reason (text)",
      "status (varchar(20))",
      "attendance_hours (decimal(5,2))",
      "has_punched (boolean)",
      "is_holiday (boolean)",
      "holiday_name (varchar(255), nullable)",
      "is_week_off (boolean)",
      "action_by_id (bigint FK -> accounts_employee.id, nullable)",
      "action_at (timestamptz, nullable)",
      "rejection_reason (text, nullable)",
      "days_granted (float)",
      "applied_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  attendance_holiday: {
    description:
      "Company holiday calendar. holiday_type values include 'public', 'company' and 'optional'. is_global determines whether the holiday applies to all locations.",
    columns: [
      "id (bigint PK)",
      "date (date UNIQUE)",
      "name (varchar(255))",
      "description (text, nullable)",
      "holiday_type (varchar(20))",
      "is_global (boolean)",
      "location_id (bigint FK -> organization_location.id, nullable)"
    ]
  },

  // =====================================================
  // NEW SHIFT AND ROSTER TABLES
  // =====================================================

  employee_shift_history: {
    description:
      "Employee shift assignment history, including permanent, temporary, weekly and roster-based assignments.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "shift_id (bigint FK -> attendance_shift.id)",
      "effective_from (date)",
      "effective_to (date, nullable)",
      "assigned_by_id (bigint FK -> accounts_employee.id, nullable)",
      "reason (text, nullable)",
      "assignment_type (varchar(30))",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  roster_employee_shift_config: {
    description:
      "Employee-specific shift eligibility, priority, work pattern, working-hour limits and configuration status. Status values: 'RUNNING', 'DRAFT', 'COMPLETED', 'CANCELLED'.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "shift_id (bigint FK -> attendance_shift.id)",
      "work_pattern_id (bigint FK -> roster_work_pattern.id)",
      "eligible (boolean)",
      "priority (integer)",
      "max_hours_per_day (decimal(5,2), nullable)",
      "max_hours_per_week (decimal(6,2), nullable)",
      "location_id (bigint FK -> organization_location.id, nullable)",
      "status (varchar(20))",
      "effective_from (date, nullable)",
      "effective_to (date, nullable)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  roster_detail: {
    description:
      "Daily employee roster assignment. Status values: 'SCHEDULED', 'OFF', 'SWAPPED', 'CANCELLED'.",
    columns: [
      "id (bigint PK)",
      "roster_id (bigint FK -> roster_schedule.id)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "roster_date (date)",
      "shift_id (bigint FK -> attendance_shift.id, nullable)",
      "status (varchar(20))",
      "is_weekly_off (boolean)",
      "notes (text, nullable)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  roster_shift_swap_request: {
    description:
      "Employee shift exchange requests. Status values: 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED'.",
    columns: [
      "id (bigint PK)",
      "roster_detail_id (bigint FK -> roster_detail.id, nullable)",
      "request_employee_id (bigint FK -> accounts_employee.id)",
      "target_employee_id (bigint FK -> accounts_employee.id)",
      "source_shift_id (bigint FK -> attendance_shift.id, nullable)",
      "target_shift_id (bigint FK -> attendance_shift.id, nullable)",
      "start_date (date, nullable)",
      "end_date (date, nullable)",
      "is_permanent (boolean)",
      "swap_type (varchar(20))",
      "reason (text)",
      "rejection_reason (text)",
      "status (varchar(20))",
      "requested_on (timestamptz)",
      "approved_by_id (bigint FK -> accounts_user.id, nullable)",
      "approved_on (timestamptz, nullable)"
    ]
  },

  roster_schedule: {
    description:
      "Parent roster schedule for a defined week. Status values: 'DRAFT', 'GENERATED', 'PUBLISHED', 'CANCELLED'. generation_type values: 'AUTO', 'MANUAL'.",
    columns: [
      "id (bigint PK)",
      "roster_configuration_id (bigint FK -> roster_configuration.id)",
      "week_start (date)",
      "week_end (date)",
      "generated_by_id (bigint FK -> accounts_user.id, nullable)",
      "generation_type (varchar(10))",
      "status (varchar(20))",
      "notes (text, nullable)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  roster_configuration: {
    description:
      "Global roster planning configuration, operating model, rotation policy, staffing limits, weekly hours and coverage rules.",
    columns: [
      "id (bigint PK)",
      "shift_id (bigint FK -> attendance_shift.id, nullable)",
      "name (varchar(150))",
      "code (varchar(50))",
      "description (text, nullable)",
      "operating_model (varchar(20))",
      "timezone_name (varchar(64))",
      "generation_frequency (varchar(20))",
      "rotation_policy (varchar(30))",
      "minimum_daily_staff (integer, nullable)",
      "maximum_daily_staff (integer, nullable)",
      "minimum_weekly_hrs (integer, nullable)",
      "maximum_weekly_hrs (integer, nullable)",
      "minimum_consective_week_off (bigint, nullable)",
      "require_weekend_coverage (boolean, nullable)",
      "require_holiday_coverage (boolean, nullable)",
      "effective_from (date, nullable)",
      "effective_to (date, nullable)",
      "is_active (boolean, nullable)",
      "created_by_id (bigint FK -> accounts_user.id, nullable)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  roster_shift_requirement: {
    description:
      "Minimum and target staffing requirements for each shift under a roster configuration.",
    columns: [
      "id (bigint PK)",
      "roster_configuration_id (bigint FK -> roster_configuration.id)",
      "shift_id (bigint FK -> attendance_shift.id)",
      "minimum_required (integer)",
      "target_required (integer)",
      "priority (integer)",
      "effective_from (date, nullable)",
      "effective_to (date, nullable)",
      "is_active (boolean)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  roster_work_pattern: {
    description:
      "Reusable work pattern defining working days per week and expected daily and weekly working hours.",
    columns: [
      "id (bigint PK)",
      "name (varchar(100))",
      "code (varchar(30) UNIQUE)",
      "working_days_per_week (smallint)",
      "hours_per_working_day (decimal(5,2))",
      "weekly_hours (decimal(6,2))",
      "description (text, nullable)",
      "is_active (boolean)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  // =====================================================
  // NEW ATTENDANCE NOTIFICATION TABLES
  // =====================================================

  attendance_shiftendnotification: {
    description:
      "Shift-end notification tracking for employee team allocations. Each allocation has a one-to-one notification record.",
    columns: [
      "id (bigint PK)",
      "allocation_id (bigint UNIQUE FK -> accounts_employeeteamallocation.id)",
      "last_notified_at (timestamptz, nullable)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)"
    ]
  },

  missing_start_time_notification_log: {
    description:
      "Notification history for managers when an employee's expected start punch is missing. Delivery status defaults to 'SENT'.",
    columns: [
      "id (bigint PK)",
      "manager_id (bigint FK -> accounts_employee.id)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "date (date)",
      "sent_at (timestamptz)",
      "status (varchar(20))"
    ]
  },

  attendance_lateclockinnotification: {
    description:
      "Notification history for late employee clock-ins, including the reporting manager notified.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "date (date)",
      "notified_at (timestamptz)",
      "manager_id (bigint FK -> accounts_employee.id)"
    ]
  },

  attendance_dailyshiftremindernotification: {
    description:
      "Daily shift reminder notification history for employees.",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "date (date)",
      "notified_at (timestamptz)"
    ]
  },

  // =====================================================
  // MANAGER-SCOPE & ORGANIZATION TABLES
  // =====================================================

  accounts_user: {
    description: "User name, email, role, and active status",
    columns: [
      "id (bigint PK)",
      "full_name (varchar)",
      "first_name (varchar)",
      "last_name (varchar)",
      "email (varchar)",
      "role (varchar)",
      "is_active (boolean)",
    ],
  },

  organization_team: {
    description: "Teams, default manager, team_type ('CBU' or 'DU'), geofence radius, and linked client",
    columns: [
      "id (bigint PK)",
      "name (varchar(255))",
      "department_id (bigint FK -> organization_department.id)",
      "default_manager_id (bigint FK -> accounts_employee.id, nullable)",
      "is_active (boolean)",
      "team_type (varchar(10))",
      "radius (varchar(100), nullable)",
      "client_name_id (bigint FK -> teams_client.id, nullable)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)",
    ],
  },

  organization_employeeteamallocation: {
    description: "Maps employees to teams for manager team scoping",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "team_id (bigint FK -> organization_team.id)",
      "allocation_percentage (numeric)",
      "start_date (date)",
      "end_date (date)",
      "is_primary (boolean)",
    ],
  },

  accounts_employeeteamallocation: {
    description: "Employee team allocation, hierarchy level, shift, allocation percentage (<= 100%), and primary manager flag",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "team_id (bigint FK -> organization_team.id)",
      "level_id (bigint FK -> organization_teamlevel.id, nullable)",
      "shift_id (bigint FK -> attendance_shift.id, nullable)",
      "allocation_percentage (decimal(5,2))",
      "start_date (date, nullable)",
      "end_date (date, nullable)",
      "is_primary (boolean)",
      "is_auto_assigned_manager (boolean)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)",
    ],
  },

  organization_teamlevel: {
    description: "Hierarchy levels inside a team (L0, L1, L2, etc.) and default timesheet approver",
    columns: [
      "id (bigint PK)",
      "team_id (bigint FK -> organization_team.id)",
      "code (varchar(20))",
      "name (varchar(100))",
      "\"order\" (integer)",
      "default_timesheet_approver_id (bigint FK -> accounts_employee.id, nullable)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)",
    ],
  },

  teams_client: {
    description: "Client master records linked to teams",
    columns: [
      "id (bigint PK)",
      "name (varchar(100))",
      "client_code (varchar(100))",
    ],
  },

  organization_department: {
    description: "Departments under business units",
    columns: [
      "id (bigint PK)",
      "name (varchar(255))",
      "code (varchar(50))",
      "business_unit_id (bigint FK -> organization_businessunit.id)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)",
    ],
  },

  organization_businessunit: {
    description: "Business units in the organization",
    columns: [
      "id (bigint PK)",
      "name (varchar(255))",
      "code (varchar(50) UNIQUE)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)",
    ],
  },

  organization_location: {
    description: "Office and branch locations",
    columns: [
      "id (bigint PK)",
      "name (varchar(255))",
      "code (varchar(50) UNIQUE)",
      "address (text, nullable)",
      "city (varchar(100), nullable)",
      "state (varchar(100), nullable)",
      "country (varchar(100), nullable)",
      "is_active (boolean)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)",
    ],
  },

  organization_project: {
    description: "Projects master. Status values: 'planning', 'active', 'on_hold', 'completed', 'cancelled'. Note exact column spelling: clinet_name.",
    columns: [
      "id (bigint PK)",
      "name (varchar(255))",
      "project_code (varchar(50) UNIQUE)",
      "code (varchar(50) UNIQUE)",
      "description (text, nullable)",
      "clinet_name (varchar(255), nullable)",
      "start_date (date, nullable)",
      "end_date (date, nullable)",
      "status (varchar(50), nullable)",
      "is_active (boolean)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)",
    ],
  },

  organization_projectallocation: {
    description: "Team-level project allocations. Note mixed-case column: \"Project_id\" must be double-quoted in PostgreSQL.",
    columns: [
      "id (bigint PK)",
      "\"Project_id\" (bigint FK -> organization_project.id)",
      "team_id (bigint FK -> organization_team.id)",
      "allocation_percentage (decimal(5,2))",
      "start_date (date, nullable)",
      "end_date (date, nullable)",
      "is_active (boolean)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)",
    ],
  },

  organization_employeeprojectallocation: {
    description: "Employee-level project allocations with allocation percentage (0-100)",
    columns: [
      "id (bigint PK)",
      "employee_id (bigint FK -> accounts_employee.id)",
      "project_id (bigint FK -> organization_project.id)",
      "team_id (bigint FK -> organization_team.id, nullable)",
      "allocation_percentage (decimal(5,2))",
      "start_date (date, nullable)",
      "end_date (date, nullable)",
      "is_active (boolean)",
      "created_at (timestamptz)",
      "updated_at (timestamptz)",
    ],
  },
};

const MANAGER_SCOPE_TABLES = Object.freeze([
    "accounts_employee",
    "accounts_user",
    "organization_team",
    "organization_employeeteamallocation",
    "accounts_employeeteamallocation",
]);

export const withManagerScope = (tables = []) => {
    if (!Array.isArray(tables)) {
        throw new TypeError("withManagerScope expects an array of table names.");
    }

    return Object.freeze([
        ...new Set([
            ...tables,
            ...MANAGER_SCOPE_TABLES,
        ]),
    ]);
};

export const INTENT_TABLE_MAP = Object.freeze({

    // Timesheets
    pending_timesheets: withManagerScope([
        "weekly_timesheet",
        "timesheet_entry",
        "attendance_weeklytimesheetreminder",
        "attendance_timesheetreminderacknowledgment",
    ]),

    timesheet_details: withManagerScope([
        "weekly_timesheet",
        "timesheet_entry",
    ]),

    timesheet_reminders: withManagerScope([
        "attendance_weeklytimesheetreminder",
        "attendance_timesheetreminderacknowledgment",
    ]),

    // Attendance
    team_attendance_presence: withManagerScope([
        "attendance",
        "attendance_keka",
        "attendance_shift",
        "attendance_exceptions",
        "attendance_exception_logs",
    ]),

    attendance_history: withManagerScope([
        "attendance",
        "attendance_keka",
        "attendance_shift",
    ]),

    attendance_regularization: withManagerScope([
        "attendance_attendanceregularization",
        "attendance",
        "attendance_keka",
    ]),

    attendance_addresses: withManagerScope([
        "Employeeattendanceaddress",
    ]),

    pending_same_day_actions: withManagerScope([
        "attendance_attendanceregularization",
        "attendance_exceptions",
        "attendance_exception_logs",
        "attendance",
        "attendance_keka",
    ]),

    attendance_exceptions: withManagerScope([
        "attendance_exceptions",
        "attendance_exception_logs",
        "attendance_attendanceregularization",
        "attendance_keka",
        "attendance_shift",
    ]),

    attendance_exception_config: Object.freeze([
        "attendance_exception_configs",
    ]),

    // Leave
    pending_leaves: withManagerScope([
        "attendance_leaveapplication",
        "attendance_leavelog",
    ]),

    leave_balance: withManagerScope([
        "attendance_leavebalance",
        "attendance_leavetype",
        "attendance_leavebalancehistory",
    ]),

    leave_history: withManagerScope([
        "attendance_leaveapplication",
        "attendance_leavetype",
        "attendance_leavelog",
        "attendance_leavebalancehistory",
    ]),

    leave_details: withManagerScope([
        "attendance_leaveapplication",
        "attendance_leavelog",
        "attendance_leavetype",
    ]),

    leave_policy: Object.freeze([
        "attendance_leavetype",
    ]),

    // Work From Home
    pending_wfh: withManagerScope([
        "wfh_application",
    ]),

    wfh_details: withManagerScope([
        "wfh_application",
    ]),

    // Comp-off
    pending_compoff: withManagerScope([
        "compoff_application",
    ]),

    compoff_details: withManagerScope([
        "compoff_application",
    ]),

    // Holidays
    holiday_calendar: Object.freeze([
        "attendance_holiday",
    ]),

    // Shift and Roster
    team_roster: withManagerScope([
        "roster_schedule",
        "roster_detail",
        "attendance_shift",
        "employee_shift_history",
    ]),

    shift_details: withManagerScope([
        "attendance_shift",
        "employee_shift_history",
    ]),

    employee_shift_history: withManagerScope([
        "employee_shift_history",
        "attendance_shift",
    ]),

    employee_shift_config: withManagerScope([
        "roster_employee_shift_config",
    ]),

    roster_details: withManagerScope([
        "roster_schedule",
        "roster_detail",
        "attendance_shift",
        "employee_shift_history",
    ]),

    shift_swap: withManagerScope([
        "roster_shift_swap_request",
        "attendance_shift",
        "employee_shift_history",
    ]),

    roster_configuration: Object.freeze([
        "roster_configuration",
    ]),

    shift_requirements: Object.freeze([
        "roster_shift_requirement",
    ]),

    work_pattern: withManagerScope([
        "roster_work_pattern",
        "roster_employee_shift_config",
        "roster_configuration",
        "attendance_shift",
        "attendance_keka",
        "attendance",
        "attendance_attendanceregularization",
        "attendance_exceptions",
        "attendance_lateclockinnotification",
        "missing_start_time_notification_log",
        "attendance_dailyshiftremindernotification",
        "weekly_timesheet",
        "timesheet_entry",
        "attendance_leaveapplication",
        "attendance_leavebalancehistory",
        "wfh_application",
        "compoff_application",
        "roster_detail",
        "roster_shift_swap_request",
        "employee_shift_history",
    ]),

    // Notifications
    attendance_notifications: withManagerScope([
        "attendance_shiftendnotification",
        "missing_start_time_notification_log",
        "attendance_lateclockinnotification",
        "attendance_dailyshiftremindernotification",
    ]),

    // Employee Directory
    employee_directory_contact: Object.freeze([
        "accounts_employee",
        "accounts_user",
    ]),

    // Employee Master / Profile
    employee_details: withManagerScope([
        "accounts_employee",
        "organization_teamlevel",
        "organization_department",
        "organization_businessunit",
        "organization_location",
    ]),

    // Projects, Clients, Team Hierarchy and Organization
    project_details: withManagerScope([
        "organization_project",
        "organization_projectallocation",
        "organization_employeeprojectallocation",
        "teams_client",
    ]),

    employee_project_allocation: withManagerScope([
        "organization_employeeprojectallocation",
        "organization_project",
        "accounts_employeeteamallocation",
    ]),

    team_hierarchy: withManagerScope([
        "accounts_employeeteamallocation",
        "organization_teamlevel",
        "teams_client",
        "organization_department",
        "organization_businessunit",
        "organization_location",
    ]),

    organization_structure: Object.freeze([
        "organization_department",
        "organization_businessunit",
        "organization_location",
        "teams_client",
    ]),

    // Combined Pending Actions
    pending_all: withManagerScope([
        "attendance_leaveapplication",
        "attendance_leavelog",
        "weekly_timesheet",
        "timesheet_entry",
        "wfh_application",
        "compoff_application",
        "attendance_attendanceregularization",
        "attendance_exceptions",
        "attendance_exception_logs",
        "attendance",
        "attendance_keka",
        "roster_shift_swap_request",
    ]),

    // Guard Intents
    mutation_attempt: Object.freeze([]),

    out_of_scope: Object.freeze([]),

});
export function formatSelectedSchemas(tableNames = []) {
  return tableNames
    .filter((name) => TABLE_SCHEMAS[name])
    .map((name) => {
      const t = TABLE_SCHEMAS[name];
      return `- ${name} (${t.description}):\n  Columns: ${t.columns.join(", ")}`;
    })
    .join("\n");
}
