import { Switch } from "antd";

const ToggleSwitch = ({ active, onToggle, label }) => <Switch size="small" checked={active} onChange={onToggle} aria-label={label} />;

export default ToggleSwitch;
