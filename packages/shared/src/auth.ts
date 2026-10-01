export interface UserDto {
  id: string;
  email: string;
  displayName: string;
}

/** The public face of a user: what other people are allowed to see. */
export interface PublicUserDto {
  id: string;
  displayName: string;
}
