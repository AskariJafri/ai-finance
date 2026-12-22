import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useEffect } from "react";
import {
  ActivityIndicator,
  View,
} from "react-native";

import { ErrorBoundary } from "../components/ErrorBoundary";
import { AuthScreen } from "../screens/AuthScreen";
import { ChatScreen } from "../screens/ChatScreen";
import { DashboardScreen } from "../screens/DashboardScreen";
import { InsightsScreen } from "../screens/InsightsScreen";
import { LinkBankScreen } from "../screens/LinkBankScreen";
import { ManageCategoriesScreen } from "../screens/ManageCategoriesScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { TransactionsScreen } from "../screens/TransactionsScreen";
import { AutoTraderScreen } from "../screens/invest/AutoTraderScreen";
import { BacktestScreen } from "../screens/invest/BacktestScreen";
import { CommitteeScreen } from "../screens/invest/CommitteeScreen";
import { ActionsScreen } from "../screens/invest/ActionsScreen";
import { DeployCashScreen } from "../screens/invest/DeployCashScreen";
import { HoldingsScreen } from "../screens/invest/HoldingsScreen";
import { InvestHomeScreen } from "../screens/invest/InvestHomeScreen";
import { PaperTradingScreen } from "../screens/paper/PaperTradingScreen";
import { ProjectionsScreen } from "../screens/invest/ProjectionsScreen";
import { RebalanceScreen } from "../screens/invest/RebalanceScreen";
import { RiskScreen } from "../screens/invest/RiskScreen";
import { ScenariosScreen } from "../screens/invest/ScenariosScreen";
import { SymbolChartScreen } from "../screens/invest/SymbolChartScreen";
import { WatchlistScreen } from "../screens/invest/WatchlistScreen";
import { linking } from "./linking";
import { useAppConfig } from "../stores/appConfig";
import { useSession } from "../stores/session";
import { fontFiles, useTheme } from "../theme";
import { Icon, IconName } from "../ui/Icon";

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const InvestNav = createNativeStackNavigator();
const HomeNav = createNativeStackNavigator();

/** One header look for every pushed screen: ground-coloured, green back. */
function useStackHeader() {
  const theme = useTheme();
  return {
    headerStyle: { backgroundColor: theme.colors.background },
    headerTintColor: theme.colors.primary,
    headerTitleStyle: { fontFamily: fontFiles["700"], color: theme.colors.text },
    headerBackTitleStyle: { fontFamily: fontFiles["500"] },
    headerShadowVisible: false,
    contentStyle: { backgroundColor: theme.colors.background },
  };
}

/**
 * Home is the dashboard plus the monthly report it links to. Insights used
 * to be a tab of its own; it now opens from Home, one tap deep, under the
 * same route name so every navigate("Insights") still lands.
 */
function HomeStack() {
  const header = useStackHeader();
  return (
    <HomeNav.Navigator screenOptions={header}>
      <HomeNav.Screen name="Dashboard" component={DashboardScreen} options={{ headerShown: false, title: "Home" }} />
      <HomeNav.Screen name="Insights" component={InsightsScreen} options={{ title: "Monthly report" }} />
    </HomeNav.Navigator>
  );
}

function InvestStack() {
  const header = useStackHeader();
  return (
    <ErrorBoundary label="Invest">
    <InvestNav.Navigator screenOptions={header}>
      <InvestNav.Screen
        name="InvestHome"
        component={InvestHomeScreen}
        options={{ headerShown: false, title: "Invest" }}
      />
      <InvestNav.Screen
        name="Holdings"
        component={HoldingsScreen}
        options={{ title: "Holdings" }}
      />
      <InvestNav.Screen
        name="Watchlist"
        component={WatchlistScreen}
        options={{ title: "Watchlist" }}
      />
      <InvestNav.Screen
        name="SymbolChart"
        component={SymbolChartScreen}
        options={({ route }: any) => ({ title: route.params?.symbol ?? "Chart" })}
      />
      <InvestNav.Screen
        name="Committee"
        component={CommitteeScreen}
        options={{ title: "AI committee" }}
      />
      <InvestNav.Screen
        name="Actions"
        component={ActionsScreen}
        options={{ title: "What should I do?" }}
      />
      <InvestNav.Screen
        name="DeployCash"
        component={DeployCashScreen}
        options={{ title: "Invest cash" }}
      />
      <InvestNav.Screen
        name="AutoTrader"
        component={AutoTraderScreen}
        options={{ title: "Auto-trader" }}
      />
      <InvestNav.Screen name="Risk" component={RiskScreen} options={{ title: "Risk" }} />
      <InvestNav.Screen
        name="Projections"
        component={ProjectionsScreen}
        options={{ title: "Projections" }}
      />
      <InvestNav.Screen
        name="Scenarios"
        component={ScenariosScreen}
        options={{ title: "Stress test" }}
      />
      <InvestNav.Screen name="Backtest" component={BacktestScreen} options={{ title: "Backtest" }} />
      <InvestNav.Screen
        name="Rebalance"
        component={RebalanceScreen}
        options={{ title: "Rebalance" }}
      />
      {/* Practice trading. It sits inside Invest but is titled as simulated
          everywhere it surfaces, so a paper trade can never read as a real one. */}
      <InvestNav.Screen
        name="Paper"
        component={PaperTradingScreen}
        options={{ title: "Practice account" }}
      />
    </InvestNav.Navigator>
    </ErrorBoundary>
  );
}

/**
 * Four tabs: where you stand, what moved, what you own, and a question.
 * Insights folded into Home and Settings sits behind the gear there —
 * places you visit occasionally, not sections you live in.
 *
 * Route names stay as they were ("Transactions" is labelled Activity) so
 * existing navigate() calls and deep links keep working.
 */
function Tabs() {
  const theme = useTheme();
  const icon = (name: IconName) =>
    function TabBarIcon({ color }: { color: string }) {
      return <Icon name={name} size={24} color={color} />;
    };
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textMuted,
        tabBarLabelStyle: { fontFamily: fontFiles["600"], fontSize: 12 },
        tabBarStyle: {
          backgroundColor: theme.colors.chrome,
          borderTopColor: theme.colors.border,
        },
      }}
    >
      <Tab.Screen name="Home" component={HomeStack} options={{ tabBarIcon: icon("home") }} />
      <Tab.Screen
        name="Transactions"
        component={TransactionsScreen}
        options={{ title: "Activity", tabBarLabel: "Activity", tabBarIcon: icon("activity") }}
      />
      <Tab.Screen name="Invest" component={InvestStack} options={{ tabBarIcon: icon("invest") }} />
      <Tab.Screen name="Ask" component={ChatScreen} options={{ tabBarIcon: icon("ask") }} />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const theme = useTheme();
  const status = useSession((s) => s.status);
  const hydrate = useSession((s) => s.hydrate);
  const hydrateConfig = useAppConfig((s) => s.hydrate);
  const configHydrated = useAppConfig((s) => s.hydrated);

  useEffect(() => {
    hydrateConfig();
    hydrate();
  }, [hydrate, hydrateConfig]);

  const base = theme.dark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: theme.colors.primary,
      background: theme.colors.background,
      card: theme.colors.background,
      text: theme.colors.text,
      border: theme.colors.border,
    },
  };
  const header = useStackHeader();

  if (status === "loading" || !configHydrated) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.colors.background,
        }}
      >
        <ActivityIndicator color={theme.colors.primary} />
      </View>
    );
  }

  return (
    <NavigationContainer theme={navTheme} linking={linking}>
      {status === "authenticated" ? (
        <Stack.Navigator screenOptions={header}>
          <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
          {/* Pushed from the Dashboard gear, and still reachable as
              navigate("Settings") from any nested screen. */}
          <Stack.Screen
            name="Settings"
            component={SettingsScreen}
            options={{ presentation: "modal", headerShown: false }}
          />
          <Stack.Screen
            name="LinkBank"
            component={LinkBankScreen}
            options={{ presentation: "modal", headerShown: false }}
          />
          <Stack.Screen
            name="ManageCategories"
            component={ManageCategoriesScreen}
            options={{ title: "Categories" }}
          />
        </Stack.Navigator>
      ) : (
        <AuthScreen />
      )}
    </NavigationContainer>
  );
}
