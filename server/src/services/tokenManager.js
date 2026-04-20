import axios from "axios";
import { config } from "../config.js";

class TokenManager {
  constructor() {
    this.token = "";
    this.expiresAt = 0;
    this.projectId = config.huawei.projectId || "";
    this.refreshingPromise = null;
    this.projectIdPromise = null;
  }

  reset(overrides = {}) {
    this.token = "";
    this.expiresAt = 0;
    this.refreshingPromise = null;
    this.projectIdPromise = null;

    if (Object.prototype.hasOwnProperty.call(overrides, "projectId")) {
      this.projectId = overrides.projectId || "";
      return;
    }

    this.projectId = config.huawei.projectId || "";
  }

  async getToken() {
    const now = Date.now();
    const refreshLeadMs = 5 * 60 * 1000;
    if (this.token && now + refreshLeadMs < this.expiresAt) {
      return this.token;
    }
    return this.refreshToken();
  }

  async refreshToken(force = false) {
    if (this.refreshingPromise && !force) {
      return this.refreshingPromise;
    }

    this.refreshingPromise = this.#fetchIamToken();
    try {
      const newToken = await this.refreshingPromise;
      return newToken;
    } finally {
      this.refreshingPromise = null;
    }
  }

  async getProjectId() {
    if (this.projectId) {
      return this.projectId;
    }
    if (this.projectIdPromise) {
      return this.projectIdPromise;
    }
    this.projectIdPromise = this.#resolveProjectId();
    try {
      return await this.projectIdPromise;
    } finally {
      this.projectIdPromise = null;
    }
  }

  #buildDomainConfig() {
    if (config.huawei.iamDomainId) {
      return { id: config.huawei.iamDomainId };
    }
    return { name: config.huawei.iamDomainName };
  }

  #buildScopeProjectConfig() {
    if (config.huawei.projectId) {
      return { id: config.huawei.projectId };
    }
    return { name: config.huawei.region };
  }

  async #resolveProjectId() {
    if (this.projectId) {
      return this.projectId;
    }

    const token = await this.getToken();
    if (this.projectId) {
      return this.projectId;
    }

    const url = `${config.huawei.iamEndpoint}/v3/auth/projects`;
    const response = await axios.get(url, {
      timeout: 12000,
      headers: {
        "X-Auth-Token": token,
      },
    });

    const projects = Array.isArray(response.data?.projects) ? response.data.projects : [];
    const byRegionName = projects.find((project) => project?.name === config.huawei.region);
    if (byRegionName?.id) {
      this.projectId = byRegionName.id;
      return this.projectId;
    }

    if (projects.length > 0 && projects[0]?.id) {
      this.projectId = projects[0].id;
      return this.projectId;
    }

    throw new Error(`Unable to resolve Huawei project id for region: ${config.huawei.region}`);
  }

  async #fetchIamToken() {
    const url = `${config.huawei.iamEndpoint}/v3/auth/tokens`;
    const body = {
      auth: {
        identity: {
          methods: ["password"],
          password: {
            user: {
              name: config.huawei.iamUsername,
              password: config.huawei.iamPassword,
              domain: this.#buildDomainConfig(),
            },
          },
        },
        scope: {
          project: this.#buildScopeProjectConfig(),
        },
      },
    };

    const response = await axios.post(url, body, {
      timeout: 12000,
      headers: {
        "Content-Type": "application/json",
      },
    });

    const subjectToken = response.headers["x-subject-token"];
    if (!subjectToken) {
      throw new Error("IAM token response missing x-subject-token");
    }

    const expiresAtIso = response.data?.token?.expires_at;
    const expiresAtMs = expiresAtIso ? Date.parse(expiresAtIso) : Date.now() + 23 * 60 * 60 * 1000;

    this.token = subjectToken;
    this.expiresAt = Number.isFinite(expiresAtMs) ? expiresAtMs : Date.now() + 23 * 60 * 60 * 1000;
    const projectIdFromToken = response.data?.token?.project?.id;
    if (projectIdFromToken) {
      this.projectId = projectIdFromToken;
    }
    return this.token;
  }
}

const tokenManager = new TokenManager();
export default tokenManager;
