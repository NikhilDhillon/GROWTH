import { CommonActions, useNavigation } from "@react-navigation/native";

import { routesWithoutOtherWorkouts } from "@/navigation/appNavigation";
import type { AppRouteName } from "@/navigation/appNavigation";

/**
 * Opens a screen and keeps at most one workout page (flow or full view) in the stack.
 * Use it to enter or leave the workout; plain navigate would leave the other page mounted.
 */
export function useOpenRoute() {
  const navigation = useNavigation();
  return (to: AppRouteName) => navigation.dispatch((state) => {
    const routes = routesWithoutOtherWorkouts(state.routes, to, `${to}-${Date.now().toString(36)}`);
    return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
  });
}
