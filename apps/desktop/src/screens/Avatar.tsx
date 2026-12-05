import { initialsOf } from '@lume/core';
import { avatarGradient, type Profile } from '@lume/ui';
import { LumeMark } from '../shell/LumeMark';

export function Avatar({ profile, size = 40 }: { profile: Profile; size?: number }) {
  const initials = initialsOf(profile.name);
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: avatarGradient(profile.avatarColor) }}
      aria-hidden="true"
    >
      {profile.photo ? (
        <img src={profile.photo} alt="" />
      ) : initials ? (
        <span className="avatar-initials">{initials}</span>
      ) : (
        <LumeMark size={size * 0.6} plain />
      )}
    </span>
  );
}
