import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.enum.shapes import MSO_SHAPE

def create_deck(output_paths):
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    # ------------------ Color Palette ------------------
    COLOR_BG = RGBColor(248, 250, 252)          # Slate 50 (#F8FAFC)
    COLOR_CARD_BG = RGBColor(255, 255, 255)     # Pure White
    COLOR_CARD_BORDER = RGBColor(226, 232, 240) # Slate 200
    COLOR_PRIMARY = RGBColor(15, 23, 42)        # Slate 900
    COLOR_MUTED = RGBColor(71, 85, 105)         # Slate 600
    COLOR_ACCENT = RGBColor(37, 99, 235)        # Blue 600
    COLOR_ACCENT_BG = RGBColor(239, 246, 255)   # Blue 50
    COLOR_ACCENT_BORDER = RGBColor(191, 219, 254) # Blue 200
    COLOR_NAVY = RGBColor(30, 41, 59)           # Slate 800
    COLOR_AMBER = RGBColor(217, 119, 6)         # Amber 600
    COLOR_EMERALD = RGBColor(16, 185, 129)      # Emerald 500
    COLOR_EMERALD_BG = RGBColor(236, 253, 245)  # Emerald 50
    COLOR_EMERALD_BORDER = RGBColor(167, 243, 208)
    COLOR_PURPLE = RGBColor(126, 34, 206)       # Purple 700
    COLOR_PURPLE_BG = RGBColor(250, 245, 255)

    blank_layout = prs.slide_layouts[6]

    def set_slide_bg(slide):
        bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, Inches(13.333), Inches(7.5))
        bg.fill.solid()
        bg.fill.fore_color.rgb = COLOR_BG
        bg.line.fill.background()
        return bg

    def add_header(slide, tag_text, title_text, subtitle_text, slide_num):
        # Category Tag Box
        tag = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(0.5), Inches(2.5), Inches(0.38))
        tag.fill.solid()
        tag.fill.fore_color.rgb = COLOR_ACCENT_BG
        tag.line.color.rgb = COLOR_ACCENT_BORDER
        tag.line.width = Pt(1)
        tf_tag = tag.text_frame
        tf_tag.word_wrap = True
        tf_tag.margin_top = Inches(0.04)
        tf_tag.margin_bottom = Inches(0.04)
        p_tag = tf_tag.paragraphs[0]
        p_tag.alignment = PP_ALIGN.CENTER
        run_tag = p_tag.add_run()
        run_tag.text = tag_text
        run_tag.font.size = Pt(10)
        run_tag.font.bold = True
        run_tag.font.color.rgb = COLOR_ACCENT
        run_tag.font.name = "Segoe UI"

        # Slide Number Badge
        num_box = slide.shapes.add_textbox(Inches(11.5), Inches(0.5), Inches(1.0), Inches(0.38))
        tf_num = num_box.text_frame
        p_num = tf_num.paragraphs[0]
        p_num.alignment = PP_ALIGN.RIGHT
        run_num = p_num.add_run()
        run_num.text = f"{slide_num} / 3"
        run_num.font.size = Pt(11)
        run_num.font.bold = True
        run_num.font.color.rgb = COLOR_MUTED
        run_num.font.name = "Segoe UI"

        # Main Title
        title_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.95), Inches(11.7), Inches(0.55))
        tf_title = title_box.text_frame
        tf_title.word_wrap = True
        tf_title.margin_top = 0
        tf_title.margin_bottom = 0
        p_title = tf_title.paragraphs[0]
        run_title = p_title.add_run()
        run_title.text = title_text
        run_title.font.size = Pt(22)
        run_title.font.bold = True
        run_title.font.color.rgb = COLOR_PRIMARY
        run_title.font.name = "Segoe UI"

        # Subtitle
        sub_box = slide.shapes.add_textbox(Inches(0.8), Inches(1.5), Inches(11.7), Inches(0.35))
        tf_sub = sub_box.text_frame
        tf_sub.word_wrap = True
        tf_sub.margin_top = 0
        tf_sub.margin_bottom = 0
        p_sub = tf_sub.paragraphs[0]
        run_sub = p_sub.add_run()
        run_sub.text = subtitle_text
        run_sub.font.size = Pt(12)
        run_sub.font.color.rgb = COLOR_MUTED
        run_sub.font.name = "Segoe UI"

    # =========================================================================
    # SLIDE 1: Executive Overview & Product Vision
    # =========================================================================
    slide1 = prs.slides.add_slide(blank_layout)
    set_slide_bg(slide1)
    add_header(
        slide1,
        "EXECUTIVE OVERVIEW",
        "Tauras AI — Next-Generation Talent Intelligence Platform",
        "Empowering talent acquisition teams with conversational discovery, semantic matching, and real-time candidate insights.",
        1
    )

    # 3 Main Cards across slide 1
    cards_s1 = [
        {
            "tag": "THE TALENT CHALLENGE",
            "tag_color": COLOR_AMBER,
            "title": "Recruitment Bottlenecks",
            "points": [
                ("Rigid ATS Keyword Search", "Traditional keyword searches miss up to 60% of top talent due to synonym gaps and rigid boolean syntax."),
                ("Manual Profile Screening", "Recruiters spend 15+ hours weekly sifting through non-standardized resumes and records."),
                ("Fragmented Tool Ecosystem", "Discovery, qualification, and scheduling exist across isolated spreadsheets, ATS, and email tools.")
            ]
        },
        {
            "tag": "THE TAURAS SOLUTION",
            "tag_color": COLOR_ACCENT,
            "title": "Conversational Talent Copilot",
            "points": [
                ("Natural Language Sourcing", "Ask queries in plain English or hands-free voice — no boolean formulas or complex filter menus needed."),
                ("Context-Aware Semantic Brain", "Understands skill equivalencies, experience tiers, notice periods, and candidate locations simultaneously."),
                ("Instant Recruiter Rationale", "Every shortlist includes transparent AI-generated explanations justifying why each candidate fits.")
            ]
        },
        {
            "tag": "MEASURABLE BUSINESS IMPACT",
            "tag_color": COLOR_EMERALD,
            "title": "High-Efficiency ROI",
            "points": [
                ("70% Faster Sourcing Cycles", "Instant extraction and ranking cuts initial candidate qualification time from hours to seconds."),
                ("3x Higher Match Precision", "Hybrid semantic scoring prevents qualified candidates from slipping through formatting cracks."),
                ("Zero Recruiter Learning Curve", "Adoption takes minutes with intuitive chat and voice modalities accessible to all team members.")
            ]
        }
    ]

    card_w = Inches(3.68)
    card_gap = Inches(0.33)
    start_x = Inches(0.8)
    top_y = Inches(2.05)
    card_h = Inches(4.0)

    for i, c in enumerate(cards_s1):
        x = start_x + i * (card_w + card_gap)
        # Card Background
        card = slide1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, top_y, card_w, card_h)
        card.fill.solid()
        card.fill.fore_color.rgb = COLOR_CARD_BG
        card.line.color.rgb = COLOR_CARD_BORDER
        card.line.width = Pt(1.5)

        # Tag inside card
        tag_box = slide1.shapes.add_textbox(x + Inches(0.2), top_y + Inches(0.18), card_w - Inches(0.4), Inches(0.28))
        tf = tag_box.text_frame
        tf.margin_top = 0
        p = tf.paragraphs[0]
        r = p.add_run()
        r.text = c["tag"]
        r.font.size = Pt(9.5)
        r.font.bold = True
        r.font.color.rgb = c["tag_color"]
        r.font.name = "Segoe UI"

        # Title inside card
        t_box = slide1.shapes.add_textbox(x + Inches(0.2), top_y + Inches(0.48), card_w - Inches(0.4), Inches(0.4))
        tf = t_box.text_frame
        tf.margin_top = 0
        p = tf.paragraphs[0]
        r = p.add_run()
        r.text = c["title"]
        r.font.size = Pt(14)
        r.font.bold = True
        r.font.color.rgb = COLOR_PRIMARY
        r.font.name = "Segoe UI"

        # Points
        py = top_y + Inches(0.95)
        for headline, desc in c["points"]:
            p_box = slide1.shapes.add_textbox(x + Inches(0.2), py, card_w - Inches(0.4), Inches(0.85))
            tf = p_box.text_frame
            tf.word_wrap = True
            tf.margin_top = 0
            tf.margin_bottom = 0
            p1 = tf.paragraphs[0]
            r1 = p1.add_run()
            r1.text = "• " + headline + "\n"
            r1.font.bold = True
            r1.font.size = Pt(11)
            r1.font.color.rgb = COLOR_NAVY
            r1.font.name = "Segoe UI"

            r2 = p1.add_run()
            r2.text = desc
            r2.font.size = Pt(10)
            r2.font.color.rgb = COLOR_MUTED
            r2.font.name = "Segoe UI"

            py += Inches(0.95)

    # Bottom Metric Banner
    banner = slide1.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(6.25), Inches(11.73), Inches(0.75))
    banner.fill.solid()
    banner.fill.fore_color.rgb = COLOR_NAVY
    banner.line.fill.background()

    metrics = [
        ("Context-Aware Engine", "384-Dim Semantic Understanding"),
        ("Dual Interaction", "Natural Voice & Text Modalities"),
        ("Instant Qualification", "Strict Criteria + Re-ranking"),
        ("Recruiter Copilot", "Synthesized Matching Rationale")
    ]
    mw = Inches(11.73) / len(metrics)
    for i, (m_title, m_desc) in enumerate(metrics):
        mb = slide1.shapes.add_textbox(Inches(0.8) + i * mw, Inches(6.32), mw, Inches(0.6))
        tf = mb.text_frame
        tf.word_wrap = True
        p1 = tf.paragraphs[0]
        p1.alignment = PP_ALIGN.CENTER
        r1 = p1.add_run()
        r1.text = m_title + "\n"
        r1.font.bold = True
        r1.font.size = Pt(11)
        r1.font.color.rgb = RGBColor(255, 255, 255)
        r1.font.name = "Segoe UI"

        r2 = p1.add_run()
        r2.text = m_desc
        r2.font.size = Pt(9.5)
        r2.font.color.rgb = RGBColor(203, 213, 225)
        r2.font.name = "Segoe UI"

    # =========================================================================
    # SLIDE 2: Current Capabilities & Solution Architecture (Phase 1)
    # =========================================================================
    slide2 = prs.slides.add_slide(blank_layout)
    set_slide_bg(slide2)
    add_header(
        slide2,
        "CURRENT CAPABILITIES (PHASE 1)",
        "Frictionless Candidate Discovery & Intelligent Retrieval",
        "A multi-stage intelligence pipeline that translates natural recruiter queries into verified, high-confidence talent shortlists.",
        2
    )

    # 3 Architecture Pillars
    cards_s2 = [
        {
            "step": "PILLAR 01",
            "title": "Natural Intent & Criteria Parsing",
            "badge": "Conversational Understanding",
            "items": [
                ("Multi-Criteria Extraction", "Interprets job roles, core technologies, notice periods, locations, and compensation targets in a single sentence."),
                ("Dynamic Logic Detection", "Intelligently differentiates between mandatory requirements ('AND') and alternative options ('OR')."),
                ("Targeted Fast-Path Lookups", "Instantly resolves specific candidate queries by name, direct email, or phone number."),
                ("Negative Exclusion Handling", "Honors negative filters such as 'exclude outside Delhi' or 'candidates not in interview stage'.")
            ]
        },
        {
            "step": "PILLAR 02",
            "title": "Deep Semantic Retrieval & Filtering",
            "badge": "Hybrid Search Engine",
            "items": [
                ("Conceptual Skill Matching", "Matches related competencies (e.g. FastAPI / Django / Python Backend) even when resumes use varied terms."),
                ("Strict Metadata Verification", "Validates hard limits (experience >2 yrs, notice period <=30 days) before presenting candidates."),
                ("Multi-Dimensional Re-Ranking", "Blends conceptual similarity scores with filter completeness for reliable candidate prioritization."),
                ("Intelligent Fallback Architecture", "If strict criteria yield zero results, the engine offers smart proximity recommendations.")
            ]
        },
        {
            "step": "PILLAR 03",
            "title": "Recruiter-First Interactive Workspace",
            "badge": "Transparent Presentation",
            "items": [
                ("Voice & Audio Modality", "Recruiters can dictate queries hands-free, supported by live audio waveform visuals and playback."),
                ("Structured Candidate Grid", "Presents candidate profiles cleanly: Candidate Name, Job Title, Current Location, and Hiring Stage."),
                ("AI Recruiter Rationale", "Generates a 3-sentence executive summary explaining exactly why each candidate was selected."),
                ("Local Session Continuity", "Maintains search history and candidate cards across recruiter sessions for seamless workflow.")
            ]
        }
    ]

    card_w2 = Inches(3.68)
    card_gap2 = Inches(0.33)
    start_x2 = Inches(0.8)
    top_y2 = Inches(2.05)
    card_h2 = Inches(3.85)

    for i, c in enumerate(cards_s2):
        x = start_x2 + i * (card_w2 + card_gap2)
        card = slide2.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, top_y2, card_w2, card_h2)
        card.fill.solid()
        card.fill.fore_color.rgb = COLOR_CARD_BG
        card.line.color.rgb = COLOR_CARD_BORDER
        card.line.width = Pt(1.5)

        # Step tag
        step_box = slide2.shapes.add_textbox(x + Inches(0.2), top_y2 + Inches(0.18), card_w2 - Inches(0.4), Inches(0.25))
        tf = step_box.text_frame
        tf.margin_top = 0
        p = tf.paragraphs[0]
        r = p.add_run()
        r.text = c["step"]
        r.font.size = Pt(9.5)
        r.font.bold = True
        r.font.color.rgb = COLOR_ACCENT
        r.font.name = "Segoe UI"

        # Card Title
        t_box = slide2.shapes.add_textbox(x + Inches(0.2), top_y2 + Inches(0.45), card_w2 - Inches(0.4), Inches(0.45))
        tf = t_box.text_frame
        tf.word_wrap = True
        tf.margin_top = 0
        p = tf.paragraphs[0]
        r = p.add_run()
        r.text = c["title"]
        r.font.size = Pt(13)
        r.font.bold = True
        r.font.color.rgb = COLOR_PRIMARY
        r.font.name = "Segoe UI"

        # Items
        py = top_y2 + Inches(1.0)
        for headline, desc in c["items"]:
            ib = slide2.shapes.add_textbox(x + Inches(0.2), py, card_w2 - Inches(0.4), Inches(0.65))
            tf = ib.text_frame
            tf.word_wrap = True
            tf.margin_top = 0
            tf.margin_bottom = 0
            p1 = tf.paragraphs[0]
            r1 = p1.add_run()
            r1.text = "✓ " + headline + ": "
            r1.font.bold = True
            r1.font.size = Pt(10.5)
            r1.font.color.rgb = COLOR_NAVY
            r1.font.name = "Segoe UI"

            r2 = p1.add_run()
            r2.text = desc
            r2.font.size = Pt(9.5)
            r2.font.color.rgb = COLOR_MUTED
            r2.font.name = "Segoe UI"

            py += Inches(0.68)

    # Process Flow Strip at bottom
    flow_bg = slide2.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(6.1), Inches(11.73), Inches(0.9))
    flow_bg.fill.solid()
    flow_bg.fill.fore_color.rgb = COLOR_ACCENT_BG
    flow_bg.line.color.rgb = COLOR_ACCENT_BORDER
    flow_bg.line.width = Pt(1)

    steps = [
        ("1. Recruiter Prompt", "Voice or text natural search query"),
        ("2. Intent & Entity AI", "Deconstructs skills, role, and tenure"),
        ("3. Semantic Retrieval", "Vectors matched against candidate pool"),
        ("4. Strict Verification", "Applies hard limits & ranking score"),
        ("5. Ranked Presentation", "Table display + recruiter rationale")
    ]
    sw = Inches(11.73) / len(steps)
    for i, (st, sd) in enumerate(steps):
        sx = Inches(0.8) + i * sw
        sb = slide2.shapes.add_textbox(sx, Inches(6.18), sw, Inches(0.75))
        tf = sb.text_frame
        tf.word_wrap = True
        p1 = tf.paragraphs[0]
        p1.alignment = PP_ALIGN.CENTER
        r1 = p1.add_run()
        r1.text = st + "\n"
        r1.font.bold = True
        r1.font.size = Pt(10.5)
        r1.font.color.rgb = COLOR_ACCENT
        r1.font.name = "Segoe UI"

        r2 = p1.add_run()
        r2.text = sd
        r2.font.size = Pt(8.5)
        r2.font.color.rgb = COLOR_MUTED
        r2.font.name = "Segoe UI"

    # =========================================================================
    # SLIDE 3: Phase 2 Vision: Autonomous Agentic Workflows
    # =========================================================================
    slide3 = prs.slides.add_slide(blank_layout)
    set_slide_bg(slide3)
    add_header(
        slide3,
        "FUTURE ROADMAP (PHASE 2)",
        "The Next Phase: Autonomous Agentic Recruitment Workflows",
        "Evolving Tauras from intelligent information retrieval to autonomous action, scheduling, and multi-system execution.",
        3
    )

    # Evolution Header Card
    evo_box = slide3.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(1.95), Inches(11.73), Inches(0.7))
    evo_box.fill.solid()
    evo_box.fill.fore_color.rgb = COLOR_NAVY
    evo_box.line.fill.background()

    evo_tf = evo_box.text_frame
    evo_tf.margin_top = Inches(0.12)
    p_evo = evo_tf.paragraphs[0]
    p_evo.alignment = PP_ALIGN.CENTER

    r = p_evo.add_run()
    r.text = "PHASE 1 (TODAY): "
    r.font.bold = True
    r.font.size = Pt(11)
    r.font.color.rgb = RGBColor(147, 197, 253) # Light Blue
    r.font.name = "Segoe UI"

    r = p_evo.add_run()
    r.text = "Smart Retrieval & Filtering    ➔➔➔    "
    r.font.size = Pt(11)
    r.font.color.rgb = RGBColor(255, 255, 255)
    r.font.name = "Segoe UI"

    r = p_evo.add_run()
    r.text = "PHASE 2 (NEXT): "
    r.font.bold = True
    r.font.size = Pt(11)
    r.font.color.rgb = RGBColor(167, 243, 208) # Light Emerald
    r.font.name = "Segoe UI"

    r = p_evo.add_run()
    r.text = "Autonomous Multi-Step Action & Workflow Orchestration"
    r.font.size = Pt(11)
    r.font.color.rgb = RGBColor(255, 255, 255)
    r.font.name = "Segoe UI"

    # 3 Action Cards for the Walkthrough
    walkthrough_cards = [
        {
            "phase": "STEP 1: PRECISION SEARCH",
            "tag_color": COLOR_ACCENT,
            "title": "Recruiter Discovery",
            "bg": COLOR_CARD_BG,
            "border": COLOR_CARD_BORDER,
            "dialogue": '“Give me all candidates having skills in Java, living in Noida, with >2 years experience and expected salary around ₹10 Lac.”',
            "action_title": "Platform Action:",
            "action_desc": "Tauras searches the talent database and retrieves 2 verified candidate profiles matching all criteria with full transparency."
        },
        {
            "phase": "STEP 2: HIGH-LEVEL INTENT",
            "tag_color": COLOR_AMBER,
            "title": "Recruiter Voice / Text Command",
            "bg": COLOR_CARD_BG,
            "border": COLOR_CARD_BORDER,
            "dialogue": '“Schedule a First Round Interview for candidate with interviewer Rahul on 12 Oct 2026 at 11:00 AM.”',
            "action_title": "Platform Action:",
            "action_desc": "The Agent autonomously parses the intent: extracts candidate ID, interviewer profile, target time slot, and interview round."
        },
        {
            "phase": "STEP 3: AUTONOMOUS AGENT",
            "tag_color": COLOR_EMERALD,
            "title": "Autonomous Execution",
            "bg": COLOR_EMERALD_BG,
            "border": COLOR_EMERALD_BORDER,
            "dialogue": "Agent autonomously executes end-to-end:",
            "action_title": "Key Actions Executed:",
            "action_desc": "• Microsoft Teams / Meet meeting created.\n• Invites & calendar links sent to both parties.\n• Candidate stage updated to 'Interview Scheduled'.\n• ATS notes & interview logs automatically synchronized."
        }
    ]

    cw3 = Inches(3.68)
    cg3 = Inches(0.33)
    sy3 = Inches(2.8)
    ch3 = Inches(3.1)

    for i, wc in enumerate(walkthrough_cards):
        x = Inches(0.8) + i * (cw3 + cg3)
        card = slide3.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, sy3, cw3, ch3)
        card.fill.solid()
        card.fill.fore_color.rgb = wc["bg"]
        card.line.color.rgb = wc["border"]
        card.line.width = Pt(1.5)

        # Header tag
        tb = slide3.shapes.add_textbox(x + Inches(0.2), sy3 + Inches(0.15), cw3 - Inches(0.4), Inches(0.25))
        tf = tb.text_frame
        tf.margin_top = 0
        p = tf.paragraphs[0]
        r = p.add_run()
        r.text = wc["phase"]
        r.font.size = Pt(9.5)
        r.font.bold = True
        r.font.color.rgb = wc["tag_color"]
        r.font.name = "Segoe UI"

        # Title
        ttb = slide3.shapes.add_textbox(x + Inches(0.2), sy3 + Inches(0.42), cw3 - Inches(0.4), Inches(0.35))
        tf = ttb.text_frame
        tf.margin_top = 0
        p = tf.paragraphs[0]
        r = p.add_run()
        r.text = wc["title"]
        r.font.size = Pt(13)
        r.font.bold = True
        r.font.color.rgb = COLOR_PRIMARY
        r.font.name = "Segoe UI"

        # Dialogue bubble box
        db = slide3.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x + Inches(0.2), sy3 + Inches(0.85), cw3 - Inches(0.4), Inches(1.05))
        db.fill.solid()
        db.fill.fore_color.rgb = RGBColor(241, 245, 249) if i != 2 else RGBColor(255, 255, 255)
        db.line.color.rgb = RGBColor(203, 213, 225)
        db.line.width = Pt(1)
        dtf = db.text_frame
        dtf.word_wrap = True
        dtf.margin_top = Inches(0.08)
        dtf.margin_bottom = Inches(0.08)
        dp = dtf.paragraphs[0]
        dr = dp.add_run()
        dr.text = wc["dialogue"]
        dr.font.italic = (i != 2)
        dr.font.size = Pt(10)
        dr.font.color.rgb = COLOR_NAVY if i != 2 else COLOR_EMERALD
        dr.font.name = "Segoe UI"

        # Platform action box
        ab = slide3.shapes.add_textbox(x + Inches(0.2), sy3 + Inches(2.0), cw3 - Inches(0.4), Inches(1.0))
        atf = ab.text_frame
        atf.word_wrap = True
        atf.margin_top = 0
        ap = atf.paragraphs[0]
        ar1 = ap.add_run()
        ar1.text = wc["action_title"] + "\n"
        ar1.font.bold = True
        ar1.font.size = Pt(10.5)
        ar1.font.color.rgb = COLOR_NAVY
        ar1.font.name = "Segoe UI"

        ar2 = ap.add_run()
        ar2.text = wc["action_desc"]
        ar2.font.size = Pt(9.5)
        ar2.font.color.rgb = COLOR_MUTED
        ar2.font.name = "Segoe UI"

    # Bottom Strategic Capabilities Ribbon
    ribbon = slide3.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.8), Inches(6.05), Inches(11.73), Inches(0.95))
    ribbon.fill.solid()
    ribbon.fill.fore_color.rgb = COLOR_CARD_BG
    ribbon.line.color.rgb = COLOR_CARD_BORDER
    ribbon.line.width = Pt(1.5)

    caps = [
        ("Calendar & Video Orchestration", "Auto-schedules MS Teams & Google Meet sessions based on real-time interviewer availability."),
        ("Multi-Channel Candidate Outreach", "Automated email & SMS/WhatsApp interview invites with one-click candidate rescheduling options."),
        ("Two-Way ATS Synchronization", "Real-time bidirectional synchronization with enterprise ATS (Greenhouse, Workday, Bullhorn)."),
        ("Auditability & Control", "Human-in-the-loop approval safeguards, full activity logs, and real-time status dashboards.")
    ]
    cap_w = Inches(11.73) / len(caps)
    for i, (ct, cd) in enumerate(caps):
        cx = Inches(0.8) + i * cap_w
        cb = slide3.shapes.add_textbox(cx + Inches(0.1), Inches(6.12), cap_w - Inches(0.2), Inches(0.8))
        tf = cb.text_frame
        tf.word_wrap = True
        p1 = tf.paragraphs[0]
        r1 = p1.add_run()
        r1.text = "⚡ " + ct + "\n"
        r1.font.bold = True
        r1.font.size = Pt(10)
        r1.font.color.rgb = COLOR_ACCENT
        r1.font.name = "Segoe UI"

        r2 = p1.add_run()
        r2.text = cd
        r2.font.size = Pt(8.5)
        r2.font.color.rgb = COLOR_MUTED
        r2.font.name = "Segoe UI"

    # =========================================================================
    # SLIDE 4: Thank You & Next Steps
    # =========================================================================
    slide4 = prs.slides.add_slide(blank_layout)
    set_slide_bg(slide4)

    # Thank you center container
    ty_card = slide4.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(1.5), Inches(1.2), Inches(10.333), Inches(5.1))
    ty_card.fill.solid()
    ty_card.fill.fore_color.rgb = COLOR_CARD_BG
    ty_card.line.color.rgb = COLOR_CARD_BORDER
    ty_card.line.width = Pt(1.5)

    # Category Tag
    tag_box = slide4.shapes.add_textbox(Inches(1.5), Inches(1.6), Inches(10.333), Inches(0.4))
    tf_tag = tag_box.text_frame
    p_tag = tf_tag.paragraphs[0]
    p_tag.alignment = PP_ALIGN.CENTER
    r_tag = p_tag.add_run()
    r_tag.text = "NEXT STEPS & OPEN DISCUSSION"
    r_tag.font.size = Pt(11)
    r_tag.font.bold = True
    r_tag.font.color.rgb = COLOR_ACCENT
    r_tag.font.name = "Segoe UI"

    # Main Thank You
    ty_title_box = slide4.shapes.add_textbox(Inches(1.5), Inches(2.1), Inches(10.333), Inches(0.8))
    tf_title = ty_title_box.text_frame
    p_title = tf_title.paragraphs[0]
    p_title.alignment = PP_ALIGN.CENTER
    r_title = p_title.add_run()
    r_title.text = "Thank You!"
    r_title.font.size = Pt(36)
    r_title.font.bold = True
    r_title.font.color.rgb = COLOR_PRIMARY
    r_title.font.name = "Segoe UI"

    # Subtitle
    ty_sub_box = slide4.shapes.add_textbox(Inches(2.0), Inches(2.95), Inches(9.333), Inches(0.5))
    tf_sub = ty_sub_box.text_frame
    p_sub = tf_sub.paragraphs[0]
    p_sub.alignment = PP_ALIGN.CENTER
    r_sub = p_sub.add_run()
    r_sub.text = "Empowering the Future of Autonomous Talent Intelligence & Recruitment"
    r_sub.font.size = Pt(14)
    r_sub.font.color.rgb = COLOR_MUTED
    r_sub.font.name = "Segoe UI"

    # 3 Summary Pillar Badges
    p_w = Inches(2.8)
    p_h = Inches(1.4)
    p_gap = Inches(0.4)
    p_start_x = Inches(2.3)
    p_y = Inches(3.65)

    pillars = [
        ("Conversational Discovery", "Hands-free voice & natural text queries with instant candidate matching."),
        ("Explainable AI Matching", "Transparent selection rationale for faster recruiter decision-making."),
        ("Autonomous Agentic Future", "End-to-end interview scheduling, meeting setup, and ATS orchestration.")
    ]

    for i, (p_title_text, p_desc) in enumerate(pillars):
        px = p_start_x + i * (p_w + p_gap)
        p_card = slide4.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, px, p_y, p_w, p_h)
        p_card.fill.solid()
        p_card.fill.fore_color.rgb = COLOR_ACCENT_BG
        p_card.line.color.rgb = COLOR_ACCENT_BORDER
        p_card.line.width = Pt(1)

        p_tb = slide4.shapes.add_textbox(px + Inches(0.15), p_y + Inches(0.15), p_w - Inches(0.3), p_h - Inches(0.3))
        p_tf = p_tb.text_frame
        p_tf.word_wrap = True
        p_p1 = p_tf.paragraphs[0]
        p_p1.alignment = PP_ALIGN.CENTER
        r1 = p_p1.add_run()
        r1.text = p_title_text + "\n"
        r1.font.bold = True
        r1.font.size = Pt(10.5)
        r1.font.color.rgb = COLOR_ACCENT
        r1.font.name = "Segoe UI"

        r2 = p_p1.add_run()
        r2.text = p_desc
        r2.font.size = Pt(9)
        r2.font.color.rgb = COLOR_MUTED
        r2.font.name = "Segoe UI"

    # Contact / Q&A Box
    contact_box = slide4.shapes.add_textbox(Inches(2.0), Inches(5.25), Inches(9.333), Inches(0.8))
    c_tf = contact_box.text_frame
    c_tf.word_wrap = True
    c_p1 = c_tf.paragraphs[0]
    c_p1.alignment = PP_ALIGN.CENTER
    c_r1 = c_p1.add_run()
    c_r1.text = "Let's build the future of hiring together.\n"
    c_r1.font.bold = True
    c_r1.font.size = Pt(13)
    c_r1.font.color.rgb = COLOR_NAVY
    c_r1.font.name = "Segoe UI"

    c_r2 = c_p1.add_run()
    c_r2.text = "Questions & Answers  |  Interactive Demo  |  Custom Pilot Discussion"
    c_r2.font.size = Pt(11)
    c_r2.font.color.rgb = COLOR_ACCENT
    c_r2.font.name = "Segoe UI"

    # Save to all destination paths
    for p in output_paths:
        prs.save(p)
        print(f"[SUCCESS] Presentation saved to: {p}")

if __name__ == "__main__":
    destinations = [
        r"C:\Users\Lenovo\Desktop\Tauras_AI_Recruitment_Deck.pptx",
        r"C:\Users\Lenovo\Desktop\chatbot_server\Tauras_AI_Recruitment_Deck.pptx"
    ]
    create_deck(destinations)
