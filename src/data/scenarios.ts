import { ScenarioPrompt } from '../types';

export const SCENARIO_PROMPTS: ScenarioPrompt[] = [
  {
    id: 'wp-standup',
    domain: 'workplace',
    title: 'Daily Standup',
    prompt: 'Walk me through what you worked on yesterday, what you are tackling today, and any blockers.',
  },
  {
    id: 'wp-stakeholder',
    domain: 'workplace',
    title: 'Stakeholder Update',
    prompt: 'Explain a project delay diplomatically and propose a realistic revised timeline.',
  },
  {
    id: 'wp-interview',
    domain: 'workplace',
    title: 'Behavioral Interview',
    prompt: 'Tell me about a time you resolved a disagreement with a teammate and what you learned.',
  },
  {
    id: 'ev-coffee',
    domain: 'everyday',
    title: 'Small Talk',
    prompt: 'Chat about your weekend plans, a recent trip, or something interesting you watched or read.',
  },
  {
    id: 'ev-errand',
    domain: 'everyday',
    title: 'Everyday Problem',
    prompt: 'Describe an issue with an order or appointment and ask for a helpful solution.',
  },
  {
    id: 'ev-opinion',
    domain: 'everyday',
    title: 'Share an Opinion',
    prompt: 'Do you prefer working from home or going into an office? Explain your reasons naturally.',
  },
];
