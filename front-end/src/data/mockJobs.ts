
import type { Job } from '../types/job';

export const mockJobs: Job[] = [
  {
    id: 1,
    title: 'Full Stack Intern',
    company: 'Example Company',
    city: 'Casablanca',
    skills: ['React', 'React Native', 'SQL', 'JavaScript'],
    description: 'Help build web features for a recruitment platform.',
    requirements: ['Understand JavaScript fundamentals', 'Be comfortable using Git'],
    workMode: 'Remote',
  },
  {
    id: 2,
    title: 'Backend Intern',
    company: 'Prefix',
    city: 'Casablanca',
    skills: ['Angular', 'Java', 'SQL', 'Spring Boot'],
    description: 'Help build backend services for a recruitment platform.',
    requirements: ['Understand Java fundamentals', 'Be comfortable using Git'],
    workMode: 'On-Site',
  },
  {
    id: 3,
    title: 'React Intern',
    company: 'PixelLab',
    city: 'Marrakesh',
    skills: ['React Native', 'C++', 'Docker', 'Python'],
    description: 'Help build candidate-facing features for a recruitment platform.',
    requirements: ['Understand React fundamentals', 'Be comfortable using Git'],
    workMode: 'Hybrid',
  },
];
