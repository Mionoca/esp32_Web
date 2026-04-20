import axios from "axios";
import { config } from "../config.js";
import tokenManager from "./tokenManager.js";

function buildPath(path) {
  return path.startsWith("/") ? path : `/${path}`;
}

async function requestIoTDA(method, path, data) {
  const normalizedPath = buildPath(path);
  const execute = async (token) =>
    axios.request({
      method,
      timeout: 15000,
      url: `${config.huawei.iotdaEndpoint}${normalizedPath}`,
      data,
      headers: {
        "Content-Type": "application/json",
        "X-Auth-Token": token,
      },
    });

  const token = await tokenManager.getToken();
  try {
    const response = await execute(token);
    return response.data;
  } catch (error) {
    if (error.response?.status === 401) {
      const refreshed = await tokenManager.refreshToken(true);
      const retried = await execute(refreshed);
      return retried.data;
    }
    throw error;
  }
}

export async function getDeviceShadow() {
  const projectId = await tokenManager.getProjectId();
  const path = `/v5/iot/${projectId}/devices/${config.huawei.deviceId}/shadow`;
  return requestIoTDA("get", path);
}

export async function sendDeviceCommand(commandBody) {
  const projectId = await tokenManager.getProjectId();
  const path = `/v5/iot/${projectId}/devices/${config.huawei.deviceId}/commands`;
  return requestIoTDA("post", path, commandBody);
}
