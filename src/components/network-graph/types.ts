import type { ComponentRef } from 'react';
import type { View } from 'react-native';

export type NetworkPerson = {
  id: string;
  firstName: string;
  /** profiles.avatar */
  face: number;
  /** What they can help with, one or two things: under the name while the map has three people or fewer, both or the first. */
  helps?: readonly string[];
};

/** Two people whom I introduced to each other. */
export type NetworkJoin = {
  a: string;
  b: string;
  /** Not seen yet: the thread draws itself, once. */
  fresh?: boolean;
  /** "You introduced Sam and Priya": what pressing it does and says. */
  label: string;
};

/** A ref to a native view, for measureInWindow. */
export type ViewRef = ComponentRef<typeof View>;
