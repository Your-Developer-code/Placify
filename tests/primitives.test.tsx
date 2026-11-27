import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Checkbox,
  Chip,
  Divider,
  EmptyState,
  ErrorState,
  Heading,
  IconButton,
  Input,
  MonoMetric,
  ProgressBar,
  RadioGroup,
  Select,
  Skeleton,
  SkipLink,
  Spinner,
  SurfaceCard,
  Switch,
  Text,
  Textarea,
  Tooltip,
} from '../src/components/primitives/index.ts';

describe('Design System Primitives Accessibility & Behavior', () => {
  it('renders disabled buttons and controls with keyboard/mouse tooltip explanations', () => {
    render(
      <div>
        <Button disabled disabledReason="Minimum CGPA of 8.0 required">
          Apply Now
        </Button>
        <IconButton disabled label="Delete" disabledReason="Locked by admin" icon={<span>x</span>} />
        <Input label="Roll No" disabled disabledReason="Locked by registrar" />
        <Textarea label="Notes" disabled disabledReason="Read-only view" />
        <Select
          label="Cohort"
          disabled
          disabledReason="Cohort locked"
          options={[{ value: 'cs', label: 'CS' }]}
        />
        <Checkbox label="Policy" checked={true} disabled disabledReason="Required" onChange={vi.fn()} />
        <Switch label="Audit" checked={true} disabled disabledReason="Managed by IT" onChange={vi.fn()} />
        <Tooltip content="Helpful tip" placement="bottom">
          <span>Trigger</span>
        </Tooltip>
      </div>,
    );

    const btn = screen.getByRole('button', { name: 'Apply Now' });
    expect(btn).toBeDisabled();
    const wrapper = btn.parentElement;
    if (wrapper) {
      fireEvent.focus(wrapper);
      expect(screen.getByRole('tooltip')).toHaveTextContent('Minimum CGPA of 8.0 required');
      fireEvent.blur(wrapper);
    }

    const trigger = screen.getByText('Trigger').parentElement;
    if (trigger) {
      fireEvent.mouseEnter(trigger);
      expect(screen.getByRole('tooltip')).toHaveTextContent('Helpful tip');
      fireEvent.mouseLeave(trigger);
    }
  });

  it('associates Input, Textarea, and Select labels and aria-invalid error messages', () => {
    render(
      <div>
        <Input label="Email Address" required error="Valid university email required" />
        <Textarea label="Cover Note" required error="Cover note required" />
        <Select
          label="Work Mode"
          error="Select a mode"
          options={[
            { value: 'hybrid', label: 'Hybrid' },
            { value: 'remote', label: 'Remote' },
          ]}
        />
      </div>,
    );

    expect(screen.getByLabelText(/Email Address/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Cover Note/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Work Mode/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByRole('alert')).toHaveLength(3);
  });

  it('supports Switch, Checkbox, RadioGroup, Chip, Avatar fallback, and Feedback primitives', () => {
    const onSwitch = vi.fn();
    const onCheck = vi.fn();
    const onRadio = vi.fn();
    const onRetry = vi.fn();
    const onHome = vi.fn();
    const onChipClick = vi.fn();
    const onChipRemove = vi.fn();

    render(
      <div>
        <SkipLink />
        <Heading level={1}>CareerForge</Heading>
        <Heading level={3}>Section</Heading>
        <Text size="xs" muted>Placement Suite</Text>
        <Text size="base">Overview</Text>
        <MonoMetric value="₹21,50,000" />
        <Avatar name="Ananya Sharma" src="/broken.jpg" size="lg" />
        <Badge tone="success" label="Eligible" />
        <Badge tone="warning" label="Pending" />
        <Badge tone="error" label="Error" />
        <Badge tone="info" label="Info" />
        <Chip label="TypeScript" active onClick={onChipClick} onRemove={onChipRemove} />
        <Switch label="Employer Visibility" description="Visible" checked={false} onChange={onSwitch} />
        <Checkbox label="Accept Policy" description="Terms" checked={true} onChange={onCheck} />
        <RadioGroup
          legend="Mode"
          name="mode"
          value="hybrid"
          onChange={onRadio}
          options={[
            { value: 'hybrid', label: 'Hybrid', description: '3 days onsite' },
            { value: 'remote', label: 'Remote' },
          ]}
        />
        <ProgressBar label="Completion" value={75} />
        <Divider />
        <Spinner />
        <Skeleton className="h-4 w-20" />
        <Alert tone="error" title="Error" description="Issue detected" action={<button type="button">Fix</button>} />
        <SurfaceCard padding="sm">Content</SurfaceCard>
        <IconButton label="Info" icon={<span>i</span>} />
        <EmptyState title="Empty" description="Nothing yet" actionLabel="Add" onAction={onRetry} />
        <ErrorState message="Failed" onRetry={onRetry} onGoHome={onHome} />
      </div>,
    );

    const img = screen.getByAltText('Ananya Sharma');
    fireEvent.error(img);
    expect(screen.getByText('AS')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'Employer Visibility' }));
    expect(onSwitch).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('checkbox'));
    expect(onCheck).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByLabelText('Remote'));
    expect(onRadio).toHaveBeenCalledWith('remote');

    fireEvent.click(screen.getByRole('button', { name: 'TypeScript' }));
    expect(onChipClick).toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Remove TypeScript'));
    expect(onChipRemove).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(onRetry).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Return to Overview' }));
    expect(onHome).toHaveBeenCalled();
  });
});
