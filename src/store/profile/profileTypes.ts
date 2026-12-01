export interface UserProfile {
  id: string;
  name: string;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  email: string;
  role: string;
  avatar?: string;
  avatar_url?: string;
  designation?: string;
  department?: string;
  phone?: string;
  mobile_number?: string;
}

export interface UpdateCurrentUserPayload {
  name?: string;
  full_name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  mobile_number?: string;
  avatar?: string;
  avatar_url?: string;
  designation?: string;
  department?: string;
}

export interface ProfileState {
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
}
