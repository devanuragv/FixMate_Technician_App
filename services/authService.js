// services/authService.js
import api, { tokenStorage } from "./apiClient";

export const login = async (email, password) => {
  // Backend stores emails lowercased at signup.
  const res = await api.post("/technician-auth/login", {
    email: String(email).trim().toLowerCase(),
    password,
  });
  await tokenStorage.setToken(res.token);
  await tokenStorage.setTechnician(res.technician);
  return res.technician;
};

/**
 * fields: { name, email, phone, serviceType, city, state, pincode, password }
 * profilePhoto / govtId: { uri, name, type } from expo-image-picker
 * (type must be image/jpeg, image/png or image/webp)
 * Account is created as "pending": the technician cannot log in until
 * an admin approves it.
 */
export const signup = async (fields, profilePhoto, govtId) => {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => form.append(k, String(v).trim()));
  form.append("profilePhoto", {
    uri: profilePhoto.uri,
    name: profilePhoto.name || "profile.jpg",
    type: profilePhoto.type || "image/jpeg",
  });
  form.append("govtId", {
    uri: govtId.uri,
    name: govtId.name || "govt-id.jpg",
    type: govtId.type || "image/jpeg",
  });
  return api.post("/technician-auth/signup", form, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 60000,
  });
};

export const logout = () => tokenStorage.clear();

export const getSession = async () => {
  const [token, technician] = await Promise.all([
    tokenStorage.getToken(),
    tokenStorage.getTechnician(),
  ]);
  return token && technician ? { token, technician } : null;
};