// src/ai/intelligence/intentClassifier.js

import GroqClient from "../../llm/groqClient.js";

export default class IntentClassifier {
  constructor() {
    this.client = new GroqClient();
  }

  async classify(query) {

  // ===================================================
  // DATE DETECTION OVERRIDE (ALWAYS SEARCH_CANDIDATES)
  // ===================================================
  const lower = query.toLowerCase();

  const datePatterns = [
    /\b\d{1,2}\/\d{1,2}\/\d{4}\b/,
    /\b\d{4}-\d{1,2}-\d{1,2}\b/,
    /\b\d{1,2}[- ](?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[- ]\d{4}\b/i,
    /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{4}\b/i,
    /\b\d{4}\b/,
    /applied\s+on/i,
    /applied\s+before/i,
    /applied\s+after/i,
    /yesterday/i,
    /last\s+week/i,
    /last\s+month/i
  ];

  if (datePatterns.some(p => p.test(lower))) {
    return { intent: "search_candidates", confidence: 1.0 };
  }



const prompt = `You are an INTENT CLASSIFIER for a hiring intelligence search engine.
Your job is to classify the user’s query into one of the predefined intents.  

OUTPUT RULES:
- Return ONLY valid JSON (no text outside JSON).
- JSON must contain exactly:
  {
    "intent": "...",
    "confidence": 0.0
  }

If the intent is unclear, return:
{
  "intent": "fallback",
  "confidence": 0.0
}

If the query is completely outside hiring / HR / candidates domain, return:
{
  "intent": "subject_out_of_bound",
  "confidence": 1.0
}

------------------------------------------
DETECTION RULES
------------------------------------------

You classify ONLY these types of intents:

NORMAL INTENTS:
- "search_candidates"        → general multi-filter search
- "location_query"           → mainly about location (city/state/country)
- "skill_query"              → mainly about skills/technologies
- "experience_query"         → mainly about experience or years of experience
- "status_query"             → mainly about hiring pipeline status (scouting, interviewed, selected, rejected)
- "count_candidates"         → queries asking "how many", "count", "number of candidates"
- "get_candidate_details"    → queries asking for a specific candidate by name or ID
- "fallback"                 → unclear or poorly structured queries

NEGATION INTENTS:
- "location_negative_filter" → exclude/without/not from a location
- "skill_negative_filter"    → exclude/without/not skilled in / without skills
- "role_negative_filter"     → exclude/without/not in a job role

OUT OF BOUNDS:
- "subject_out_of_bound"     → not related to hiring/candidates

------------------------------------------
NEGATION KEYWORDS
------------------------------------------
Detect negation if the query contains: 
(not, no, not in, not from, without, exclude, except, outside, outside of, other than)

------------------------------------------
MULTI-FILTER RULE (MOST IMPORTANT)
------------------------------------------
If the query contains MORE THAN ONE filter such as:
- status + skill
- skill + location
- status + location
- status + skill + location
- any combination of multiple candidate attributes

Then ALWAYS classify:
{
  "intent": "search_candidates",
  "confidence": 1.0
}

Examples:
"python developers in mumbai"
"candidates with status scouting skilled in java"
"all mumbai candidates who know python and node"
"candidates in delhi with 3 years experience skilled in react"
"show python candidates living in pune who are in interview stage"

All the above → intent = "search_candidates".

------------------------------------------
SPECIFIC INTENT RULES
------------------------------------------

1. COUNT QUERIES:
If the query includes:
(count, how many, number of, total candidates)
→ intent = "count_candidates"

2. SPECIFIC CANDIDATE:
If query includes a specific person name or ID
→ intent = "get_candidate_details"

3. MAINLY ONE FILTER:
If the entire query is primarily about:
- only location → intent = "location_query"
- only skill → intent = "skill_query"
- only status → intent = "status_query"
- only experience → intent = "experience_query"

4. NEGATION:
If negation applies to:
- location → location_negative_filter
- skill → skill_negative_filter
- job role → role_negative_filter

------------------------------------------
OUT OF CONTEXT RULE
------------------------------------------
If the query is NOT related to:
- candidates
- skills
- job roles
- hiring
- HR analytics
- recruitment pipeline

Then return subject_out_of_bound.

------------------------------------------
EXAMPLES
------------------------------------------

Example 1:
Query: "give python candidates in mumbai"
Output:
{ "intent": "search_candidates", "confidence": 1.0 }

Example 2:
Query: "all candidates having status scouting and skilled in java"
Output:
{ "intent": "search_candidates", "confidence": 1.0 }

Example 3:
Query: "how many candidates live in delhi"
Output:
{ "intent": "count_candidates", "confidence": 1.0 }

Example 4:
Query: "candidates not from mumbai"
Output:
{ "intent": "location_negative_filter", "confidence": 1.0 }

Example 5:
Query: "python candidates"
Output:
{ "intent": "skill_query", "confidence": 1.0 }

------------------------------------------
NOW CLASSIFY THE USER QUERY STRICTLY.
------------------------------------------

USER QUERY:
"${query}"

Return ONLY the JSON object:
{
  "intent": "...",
  "confidence": 0.0
}
`.trim();

const result = await this.client.generate(prompt, {
  temperature: 0,
  max_tokens: 200
});

 console.log(":thissss-->>",result)

    if (!result.success) {
      return { intent: "fallback", confidence: 0 };
    }

    try {
      const parsed = JSON.parse(result.text);
      
      const valid = [
        "search_candidates",
        "location_query",
        "location_negative_filter",
        "skill_negative_filter",
        "role_negative_filter",
        "skill_query",
        "experience_query",
        "status_query",
        "count_candidates",
        "get_candidate_details",
        "subject_out_of_bound",
        "fallback"
      ];

      if (!valid.includes(parsed.intent)) {
        return { intent: "fallback", confidence: 0 };
      }

      return parsed;
    } catch {
      return { intent: "fallback", confidence: 0 };
    }
  }
}