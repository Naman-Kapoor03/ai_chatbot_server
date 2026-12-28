// src/ai/sql/mongoPipelineBuilder.js
import pipelineSchema from "./pipelineSchema.json" assert { type: "json" };
import { getVectorStore } from "../../db/vector.js";

export class MongoPipelineBuilder {
  constructor() {
    this.schema = pipelineSchema;
  }

  validateStage(stageName, stageBody) {
    // Check if stage is allowed
    if (!this.schema.allowedStages.includes(stageName)) {
      throw new Error(`Stage "${stageName}" is not allowed`);
    }

    // Validate fields (if not wildcard)
    const allowed = this.schema.allowedFields[stageName];
    if (allowed !== "*" && Object.keys(stageBody).some(k => !allowed.includes(k))) {
      throw new Error(
        `Invalid field(s) in stage "${stageName}". Allowed: ${allowed.join(", ")}`
      );
    }
  }

  /**
   * Build a MongoDB pipeline from JSON AST
   */
  async buildPipeline(ast) {
    const pipeline = [];

    for (const [stageName, stageBody] of Object.entries(ast)) {
      this.validateStage(stageName, stageBody);

      switch (stageName) {
        case "vectorSearch":
          const store = await getVectorStore();
          const embedding = await store.embeddings.embedQuery(stageBody.query);

          pipeline.push({
            $vectorSearch: {
              index: process.env.MONGO_ATLAS_INDEX_NAME,
              path: process.env.VECTOR_FIELD_NAME,
              queryVector: embedding,
              limit: stageBody.limit || 10
            }
          });
          break;

        case "match":
          pipeline.push({ $match: stageBody });
          break;

        case "project":
          pipeline.push({ $project: stageBody });
          break;

        case "sort":
          pipeline.push({ $sort: stageBody });
          break;

        case "limit": {
          const limit = Number(stageBody);
          pipeline.push({ $limit: Math.max(limit || 100, 1) });
          break;
        }


        case "group":
          pipeline.push({ $group: stageBody });
          break;

        default:
          throw new Error(`Unhandled stage: ${stageName}`);
      }
    }

    return pipeline;
  }
}

export default MongoPipelineBuilder;