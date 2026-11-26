// services/profileService.js
import api, { resolveAssetUrl } from "./apiClient";

export const getProfile = async (technicianId) => {
  const res = await api.get(`/technician/profile/${technicianId}`);
  const t = res.technician;
  return { ...t, profilePhotoUrl: resolveAssetUrl(t.profilePhotoUrl) };
};

// Only these fields are editable. undefined values are stripped
// because Firestore rejects them.
export const updateProfile = (technicianId, fields) => {
  const allowed = ["name", "phone", "city", "state", "pincode", "experience"];
  const body = {};
  allowed.forEach((k) => {
    if (fields[k] !== undefined) body[k] = fields[k];
  });
  return api.put(`/technician/profile/${technicianId}`, body);
};

export const updateProfilePhoto = async (technicianId, photo) => {
  const form = new FormData();
  form.append("profilePhoto", {
    uri: photo.uri,
    name: photo.name || "profile.jpg",
    type: photo.type || "image/jpeg",
  });
  const res = await api.put(`/technician/profile-photo/${technicianId}`, form, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 60000,
  });
  return resolveAssetUrl(res.profilePhotoUrl);
};

// One-time upload. The backend locks it afterwards.
export const uploadGovtId = (technicianId, image) => {
  const form = new FormData();
  form.append("govtId", {
    uri: image.uri,
    name: image.name || "govt-id.jpg",
    type: image.type || "image/jpeg",
  });
  return api.post(`/technician/govt-id/${technicianId}`, form, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 60000,
  });
};

export const changePassword = (technicianId, currentPassword, newPassword) =>
  api.put(`/technician/change-password/${technicianId}`, {
    currentPassword,
    newPassword,
  });

export const getReviews = async (technicianId) => {
  const res = await api.get(`/technician/reviews/${technicianId}`);
  return res.reviews;
};

// status: "Available" | "Offline". Going Available fails with
// err.data.locationRequired === true if no location is saved yet.
export const setAvailability = (technicianId, status) =>
  api.put(`/technician/availability/${technicianId}`, { status });

// Call with expo-location coordinates before going Available.
export const updateLocation = (latitude, longitude) =>
  api.put("/technician/location", { latitude, longitude });